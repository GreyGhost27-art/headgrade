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
