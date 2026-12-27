import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePage } from "../src/parse.js";
import { painter, report } from "../src/report.js";
import { checkBasics } from "../src/rules/basics.js";
import { score } from "../src/score.js";
import type { Source, Status } from "../src/types.js";

const GOOD = {
  lang: ' lang="en"',
  charset: '<meta charset="utf-8">',
  title: "<title>A clear example page title</title>",
  description: `<meta name="description" content="${"a".repeat(100)}">`,
  canonical: '<link rel="canonical" href="https://example.com/">',
  favicon: '<link rel="icon" href="/favicon.ico">',
  viewport: '<meta name="viewport" content="width=device-width">',
  h1: "<h1>Example</h1>",
  extra: "",
};

function check(parts: Partial<typeof GOOD> = {}, source: Partial<Source> = {}) {
  const p = { ...GOOD, ...parts };
  const html = `<!doctype html><html${p.lang}><head>${p.charset}${p.title}${p.description}${p.canonical}${p.favicon}${p.viewport}${p.extra}</head><body>${p.h1}</body></html>`;
  return checkBasics(parsePage(html), {
    url: "https://example.com/",
    label: "",
    html,
    robotsHeader: undefined,
    ...source,
  });
}

test("a good page passes all scored checks and scores 100", () => {
  const findings = check();
  assert.deepEqual(findings.filter((f) => f.id !== "apple-touch-icon" && f.status !== "pass"), []);
  assert.equal(score(findings), 100);
});

test("app-shell: counts readable HTML and keeps a possible shell out of the score", () => {
  const headings = "<h1>Hel<em>lo</em> world</h1>";
  const body = `${headings}<div id="root"> </div>
    <p hidden>Hidden words do not count</p>
    <template><p>Template words do not count</p></template>
    <script type="application/json">"Embedded data does not count"</script>`;
  const findings = check({ h1: body, extra: '<script type="module" src="./app.js"></script>' });
  const finding = findings.find((item) => item.id === "app-shell");
  assert.equal(finding?.status, "info");
  assert.equal(finding?.weight, 0);
  assert.match(finding?.message ?? "", /with 2 readable words/);
  assert.equal(score(findings), 100);
});

test("app-shell: short static pages, server-rendered apps and pages with readable content stay quiet", () => {
  const app = '<script src="./app.js"></script>';
  for (const h1 of [
    `<h1>Contact</h1>${app}`,
    `<div id="app"><h1>Contact</h1></div>${app}`,
    `<div id="app"><svg><title>Chart</title></svg></div>${app}`,
    '<h1>Contact</h1><div id="root"></div><script type="application/json" src="./data.json"></script>',
    `<div id="__next"></div><p>One two three four five six seven eight nine ten more</p>${app}`,
  ]) {
    assert.equal(check({ h1 }).find((item) => item.id === "app-shell"), undefined, h1);
  }
});

test("app-shell: ignores a noscript message", () => {
  const h1 = `<noscript>We're sorry but this app doesn't work properly without JavaScript enabled. Please enable it.</noscript>
    <div id="app"></div><script src="./app.js"></script>`;
  assert.match(check({ h1 }).find((item) => item.id === "app-shell")?.message ?? "", /with 0 readable words/);
});

test("snippet: reads every header form, uses the lowest limit and ignores other crawlers", () => {
  const snippet = (robotsHeader?: string, extra = "") =>
    check({ extra }, { robotsHeader }).find((item) => item.id === "snippet")?.message;
  assert.match(snippet("max-image-preview:large, max-snippet:50") ?? "", /max-snippet:50 /);
  assert.match(snippet("unavailable_after: 25 Jun 2030 15:00:00 PST, nosnippet") ?? "", /nosnippet/);
  assert.match(snippet("max-snippet: 50") ?? "", /max-snippet:50 /);
  assert.match(snippet(undefined, '<meta name="robots" content="max-snippet:200, max-snippet: 20">') ?? "", /max-snippet:20 /);
  assert.equal(snippet("otherbot: nosnippet"), undefined);
  assert.equal(snippet("max-snippet:-1"), undefined);
});

test("app-shell: recognizes an inline script and an empty mount", () => {
  const finding = check({ h1: '<main id="app"></main><script>loadApp()</script>' })
    .find((item) => item.id === "app-shell");
  assert.match(finding?.message ?? "", /with 0 readable words/);
});

const cases: [string, string, Status, Partial<typeof GOOD>, Partial<Source>?][] = [
  ["missing title", "title", "fail", { title: "" }],
  ["empty title", "title", "fail", { title: "<title> </title>" }],
  ["short title", "title", "warn", { title: "<title>Home</title>" }],
  ["long title", "title", "warn", { title: `<title>${"a".repeat(61)}</title>` }],
  ["60 character title", "title", "pass", { title: `<title>${"a".repeat(60)}</title>` }],
  ["two titles", "title", "warn", { extra: GOOD.title }],
  ["SVG title is ignored", "title", "pass", { h1: "<h1>Hi</h1><svg><title>Icon</title></svg>" }],
  ["missing description", "description", "fail", { description: "" }],
  ["short description", "description", "warn", { description: '<meta name="description" content="Hi">' }],
  ["two descriptions", "description", "warn", { extra: GOOD.description }],
  ["missing canonical", "canonical", "warn", { canonical: "" }],
  ["relative canonical", "canonical", "warn", { canonical: '<link rel="canonical" href="/a">' }],
  ["conflicting canonicals", "canonical", "fail", { extra: '<link rel="canonical" href="https://example.com/b">' }],
  ["other host canonical", "canonical", "warn", { canonical: '<link rel="canonical" href="https://other.com/">' }],
  ["non-web canonical", "canonical", "fail", { canonical: '<link rel="canonical" href="mailto:a@example.com">' }],
  ["canonical in a local file", "canonical", "pass", {}, { url: undefined }],
  ["nosnippet meta", "snippet", "info", { extra: '<meta name="robots" content="nosnippet">' }],
  ["max-snippet header", "snippet", "info", {}, { robotsHeader: "max-snippet:50" }],
  ["missing language", "lang", "warn", { lang: "" }],
  ["invalid language", "lang", "warn", { lang: ' lang="en_US"' }],
  ["regional language and x-default", "hreflang", "pass", { extra: '<link rel="ALTERNATE" hreflang="fr-CA" href="https://example.ca/"><link rel="alternate" hreflang="x-default" href="https://example.com/">' }],
  ["invalid alternate language", "hreflang", "warn", { extra: '<link rel="alternate" hreflang="en_US" href="https://example.com/">' }],
  ["relative alternate destination", "hreflang", "warn", { extra: '<link rel="alternate" hreflang="de" href="/de/">' }],
  ["empty alternate language", "hreflang", "warn", { extra: '<link rel="alternate" hreflang href="https://example.com/">' }],
  ["alternate without a destination", "hreflang", "warn", { extra: '<link rel="alternate" hreflang="de">' }],
  ["non-web alternate destination", "hreflang", "warn", { extra: '<link rel="alternate" hreflang="de" href="mailto:de@example.com">' }],
  ["missing charset", "charset", "warn", { charset: "" }],
  ["empty charset", "charset", "warn", { charset: '<meta charset=" ">' }],
  ["http-equiv charset", "charset", "pass", { charset: '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">' }],
  ["charset in another tag", "charset", "warn", { charset: '<meta name="keywords" content="charset=utf-8">' }],
  ["missing viewport", "viewport", "fail", { viewport: "" }],
  ["viewport with only initial-scale", "viewport", "pass", { viewport: '<meta name="viewport" content="initial-scale=1">' }],
  ["zoom blocked", "viewport", "warn", { viewport: '<meta name="viewport" content="width=device-width, user-scalable=no">' }],
  ["missing H1", "h1", "warn", { h1: "" }],
  ["two H1s", "h1", "warn", { h1: "<h1>A</h1><h1>B</h1>" }],
  ["image H1 with alt text", "h1", "pass", { h1: '<h1><img alt="Acme"></h1>' }],
  ["missing favicon", "favicon", "warn", { favicon: "" }],
  ["empty favicon href", "favicon", "warn", { favicon: '<link rel="icon" href=" ">' }],
  ["shortcut icon", "favicon", "pass", { favicon: '<link rel="shortcut icon" href="/favicon.ico">' }],
  ["favicon inside template is ignored", "favicon", "warn", { favicon: '<template><link rel="icon" href="/favicon.ico"></template>' }],
  ["noindex tag", "indexable", "fail", { extra: '<meta name="robots" content="noindex, follow">' }],
  ["none tag", "indexable", "fail", { extra: '<meta name="ROBOTS" content="NONE">' }],
  ["max-image-preview:none is indexable", "indexable", "pass", { extra: '<meta name="robots" content="max-image-preview:none">' }],
  ["noindex header", "indexable", "fail", {}, { robotsHeader: "nofollow, noindex" }],
  ["Googlebot header", "indexable", "fail", {}, { robotsHeader: "googlebot: noindex" }],
  ["header for another bot", "indexable", "pass", {}, { robotsHeader: "otherbot: noindex, nofollow" }],
  ["max-image-preview:none header", "indexable", "pass", {}, { robotsHeader: "max-image-preview:none" }],
];

for (const [name, id, status, parts, source] of cases) {
  test(`${id}: ${name}`, () => {
    const finding = check(parts, source).find((f) => f.id === id);
    assert.equal(finding?.status, status, finding?.message);
    if (status !== "pass") assert.ok(finding?.fix);
  });
}

test("feeds and inert language links do not affect the score", () => {
  const extra = '<link rel="alternate" type="application/rss+xml" href="/feed"><template><link rel="alternate" hreflang="fr" href="/fr/"></template>';
  assert.deepEqual(check({ extra }), check());
  assert.ok(!check().some((f) => f.id === "hreflang"));
});

test("favicon warning notes /favicon.ico fallback", () => {
  const finding = check({ favicon: "" }).find((f) => f.id === "favicon");
  assert.equal(finding?.status, "warn");
  assert.match(finding?.message ?? "", /\/favicon\.ico/);
});

test("score gives half points for a warning and ignores info", () => {
  const base = { id: "x", group: "g", message: "" };
  assert.equal(score([
    { ...base, status: "pass", weight: 10 },
    { ...base, status: "warn", weight: 10 },
    { ...base, status: "fail", weight: 20 },
    { ...base, status: "info", weight: 50 },
  ]), 38);
  assert.equal(score([]), 0);
});

test("page text cannot send terminal escape codes", () => {
  const findings = check({ canonical: '<link rel="canonical" href="\u001b[2Jbad\u0007">' });
  assert.doesNotMatch(report("x\u001b]0;hi\u0007", 1, findings, painter(false)), /[\u001b\u0007]/);
});

test("Apple touch icons are informational and distinct from favicons", () => {
  const missing = check().find(f => f.id === "apple-touch-icon");
  assert.equal(missing?.status, "info");
  assert.equal(missing?.weight, 0);
  assert.match(missing?.message ?? "", /apple-touch-icon\.png/);
  const extra = '<link rel="APPLE-TOUCH-ICON" href=" /small.png "><link rel="apple-touch-icon" href="/large.png">';
  const found = check({ extra }).find(f => f.id === "apple-touch-icon");
  assert.equal(found?.status, "info");
  assert.match(found?.message ?? "", /small\.png.*large\.png/);
  assert.equal(score(check({ extra })), score(check()));
});

test("viewport warns only for a numeric maximum-scale below two", () => {
  for (const value of ["0", ".5", "1", "1.0", "1.99", "2", "5", "-1", "1px", ""]) {
    const viewport = `<meta name="viewport" content="width=device-width, Maximum-Scale = ${value}">`;
    const result = check({ viewport }).find(f => f.id === "viewport");
    assert.ok(result);
    assert.equal(result.weight, 10);
    if (["0", ".5", "1", "1.0", "1.99"].includes(value)) {
      assert.equal(result.status, "warn", value);
      assert.match(result.fix ?? "", /maximum-scale/);
    } else {
      assert.equal(result.status, "pass", value);
    }
  }
});

test("meta refresh reports a destination without changing the score", () => {
  const extra = `<meta http-equiv="Refresh" content="0; URL = '/next?a=1;b=2'">`;
  const result = check({ extra }).find(f => f.id === "meta-refresh");
  assert.equal(result?.status, "info");
  assert.equal(result?.weight, 0);
  assert.ok(result?.message.includes("/next?a=1;b=2"));
  assert.match(result?.fix ?? "", /server-side/);
  assert.equal(score(check({ extra })), score(check()));
  for (const html of ["", `<noscript>${extra}</noscript>`, '<meta http-equiv="refresh" content="30">']) {
    assert.ok(!check({ extra: html }).some(f => f.id === "meta-refresh"));
  }
});
