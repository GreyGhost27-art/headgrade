import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePage } from "../src/parse.js";
import { checkStructured } from "../src/rules/structured.js";
import type { Status } from "../src/types.js";

const script = (body: unknown, type = "application/ld+json") =>
  `<script type="${type}">${typeof body === "string" ? body : JSON.stringify(body)}</script>`;
const context = "https://schema.org";
const good = { "@context": context, "@type": "Organization", name: "A < B & C" };

const cases: [string, string, Status, Status | undefined][] = [
  ["none", "", "warn", undefined],
  ["other scripts are ignored", "<script>{</script>", "warn", undefined],
  ["one item", script(good), "pass", "pass"],
  ["type with a charset", script(good, "application/ld+json; charset=utf-8"), "pass", "pass"],
  ["array of items", script([good, good]), "pass", "pass"],
  ["list of types", script({ ...good, "@type": ["Store", "Place"] }), "pass", "pass"],
  ["http context with a slash", script({ ...good, "@context": "http://schema.org/" }), "pass", "pass"],
  ["@vocab context", script({ ...good, "@context": { "@vocab": "https://schema.org/" } }), "pass", "pass"],
  ["graph with a reference", script({ "@context": context, "@graph": [good, { "@id": "#a" }] }), "pass", "pass"],
  ["broken JSON", script("{,}"), "fail", undefined],
  ["empty script", script(" "), "fail", undefined],
  ["one good, one broken", script(good) + script("{"), "fail", "pass"],
  ["no context", script({ "@type": "Thing" }), "pass", "fail"],
  ["wrong context", script({ ...good, "@context": "https://example.com" }), "pass", "fail"],
  ["no type", script({ "@context": context }), "pass", "fail"],
  ["graph item with no type", script({ "@context": context, "@graph": [good, { name: "x" }] }), "pass", "fail"],
  ["empty graph", script({ "@context": context, "@graph": [] }), "pass", "fail"],
  ["not an object", script("null"), "pass", "fail"],
];
for (const [name, html, syntax, shape] of cases) {
  test(`JSON-LD: ${name}`, () => {
    const findings = new Map(checkStructured(parsePage(html)).map((f) => [f.id, f]));
    assert.equal(findings.get("json-ld")?.status, syntax);
    assert.equal(findings.get("json-ld-type")?.status, shape);
  });
}

const article = { "@context": context, "@type": "Article" };
const now = new Date("2026-06-15T12:00:00Z");
const articleFinding = (body: unknown) =>
  checkStructured(parsePage(script(body)), now).find((finding) => finding.id === "article-dates");

test("article dates: reports missing publication in a graph without affecting the score", () => {
  const finding = articleFinding({
    "@context": context,
    "@graph": [{ "@type": ["Thing", "https://schema.org/NewsArticle"] }],
  });
  assert.equal(finding?.message, "Missing datePublished");
  assert.equal(finding?.status, "info");
  assert.equal(finding?.weight, 0);
});

test("article dates: accepts valid publication, optional modification and unrelated items", () => {
  assert.equal(articleFinding({ ...article, datePublished: "2024-02-29" }), undefined);
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-06-15",
    dateModified: "2026-06-15T00:15:00+10:00",
  }), undefined);
  assert.equal(articleFinding(good), undefined);
});

test("article dates: rejects impossible dates and times", () => {
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-02-30",
    dateModified: "2026-06-15T25:00:00Z",
  })?.message, "datePublished is not a valid date. dateModified is not a valid date");
});

test("article dates: detects future calendar dates and explicit instants", () => {
  assert.equal(articleFinding({
    ...article,
    "@type": "BlogPosting",
    datePublished: "2026-06-17",
  })?.message, "datePublished is in the future");
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-06-15",
    dateModified: "2026-06-15T09:00:00-04:00",
  })?.message, "dateModified is in the future");
});

test("article dates: compares times with explicit offsets", () => {
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-06-15T09:00:00Z",
    dateModified: "2026-06-15T10:00:00+02:00",
  })?.message, "dateModified is earlier than datePublished");
});

test("article dates: allows for time zones ahead of UTC and values of different precision", () => {
  assert.equal(articleFinding({ ...article, datePublished: "2026-06-16" }), undefined);
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-06-10",
    dateModified: "2026-06-09T23:00:00-05:00",
  }), undefined);
  assert.equal(articleFinding({
    ...article,
    datePublished: "2026-06-10",
    dateModified: "2026-06-09",
  })?.message, "dateModified is earlier than datePublished");
});
