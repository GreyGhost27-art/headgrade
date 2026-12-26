import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowed, parseRobots } from "../src/robots.js";
import { checkCrawlers } from "../src/rules/crawlers.js";
import type { SiteFile } from "../src/types.js";

const cases: [string, boolean, string, string?, string?][] = [
  ["empty file", true, ""],
  ["wildcard group", false, "User-agent: *\nDisallow: /"],
  ["empty disallow", true, "User-agent: *\nDisallow:"],
  ["named group replaces *", true, "User-agent: *\nDisallow: /\n\nUser-agent: TestBot\nDisallow: /private"],
  ["another bot's group", true, "User-agent: OtherBot\nDisallow: /"],
  ["name ignores case and version", false, "USER-AGENT: testbot/2.1\nDISALLOW: /"],
  ["name is not a prefix match", true, "User-agent: Test\nDisallow: /"],
  ["shared group", false, "User-agent: OtherBot\nUser-agent: TestBot\nDisallow: /"],
  ["unknown lines do not split a group", false, "User-agent: TestBot\nCrawl-delay: 5\nUser-agent: OtherBot\nDisallow: /"],
  ["same name twice is combined", false, "User-agent: TestBot\nDisallow: /a\n\nUser-agent: TestBot\nDisallow: /page"],
  ["rules before any group are ignored", true, "Disallow: /\nUser-agent: *\nAllow: /"],
  ["longest rule wins", true, "User-agent: *\nAllow: /page\nDisallow: /"],
  ["order does not matter", false, "User-agent: *\nAllow: /\nDisallow: /page"],
  ["allow wins a tie", true, "User-agent: *\nDisallow: /page\nAllow: /page"],
  ["paths are case sensitive", true, "User-agent: *\nDisallow: /PAGE"],
  ["comments, BOM and CRLF", false, "\ufeffUser-agent: * # all\r\nDisallow: /page # no\r\n"],
  ["star in the middle", false, "User-agent: *\nDisallow: /*.pdf", "/docs/a.pdf?x=1"],
  ["end anchor matches", false, "User-agent: *\nDisallow: /*.pdf$", "/docs/a.pdf"],
  ["end anchor misses", true, "User-agent: *\nDisallow: /*.pdf$", "/docs/a.pdf?x=1"],
  ["anchored exact path", true, "User-agent: *\nDisallow: /$"],
  ["parts may not overlap", true, "User-agent: *\nDisallow: /ab*ba$", "/aba"],
  ["query string", false, "User-agent: *\nDisallow: /*?sort=", "/list?sort=asc"],
  ["percent encoding", false, "User-agent: *\nDisallow: /caf%c3%a9", "/café"],
  ["unencoded pattern", false, "User-agent: *\nDisallow: /café", "/caf%C3%A9"],
];
for (const [name, expected, text, path = "/page"] of cases) {
  test(`robots.txt: ${name}`, () => {
    const url = new URL(path, "https://example.com").href;
    assert.equal(isAllowed(parseRobots(text), "TestBot", url), expected);
  });
}

test("a hostile robots.txt pattern is still fast", () => {
  const robots = parseRobots(`User-agent: *\nDisallow: /${"*a".repeat(5000)}b$`);
  const start = performance.now();
  assert.equal(isAllowed(robots, "x", `https://example.com/${"a".repeat(8000)}`), true);
  assert.ok(performance.now() - start < 1000);
});

const missing: SiteFile = { state: "missing" };
const check = (robots: SiteFile, llms = missing) =>
  new Map(checkCrawlers("https://example.com/", robots, llms).map((f) => [f.id, f]));

test("no robots.txt allows every crawler", () => {
  const found = check(missing);
  assert.equal(found.get("googlebot")?.status, "pass");
  assert.doesNotMatch(found.get("ai-search")!.message, /blocked/);
});

test("blocking AI crawlers is reported but not scored", () => {
  const found = check({
    state: "found",
    text: "User-agent: GPTBot\nUser-agent: PerplexityBot\nDisallow: /",
  });
  for (const id of ["ai-search", "ai-training", "llms-txt"]) {
    assert.equal(found.get(id)?.status, "info");
    assert.equal(found.get(id)?.weight, 0);
  }
  assert.match(found.get("ai-search")!.message, /blocked: PerplexityBot$/);
  assert.match(found.get("ai-training")!.message, /blocked: GPTBot$/);
  assert.equal(found.get("googlebot")?.status, "pass");
});

test("blocking Googlebot fails, and an unreadable robots.txt warns", () => {
  const blocked = check({ state: "found", text: "User-agent: *\nDisallow: /" });
  assert.equal(blocked.get("googlebot")?.status, "fail");
  const down = check({ state: "unavailable", reason: "HTTP 503" });
  assert.equal(down.get("googlebot")?.status, "warn");
  assert.equal(down.has("ai-search"), false);
});


test("AI user-request agents are shown as info", () => {
  const found = check({
    state: "found",
    text: "User-agent: ChatGPT-User\nDisallow: /",
  });
  assert.equal(found.get("ai-user")?.status, "info");
  assert.equal(found.get("ai-user")?.weight, 0);
  assert.match(found.get("ai-user")!.message, /blocked: ChatGPT-User/);
  assert.match(found.get("ai-user")!.message, /when a user asks/);
});
