import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable, Writable } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LIMITS, runBatch } from "../src/batch.js";

const path = (file: string) =>
  fileURLToPath(new URL(`../../${file}`, import.meta.url));
const cli = path("build/src/cli.js");
const html = readFileSync(path("test/fixtures/good.html"), "utf8");
const page = (parts: object = {}) =>
  JSON.stringify({ url: "https://example.com/", html, ...parts });

async function batch(lines: string[], limits = {}) {
  let text = "";
  const output = new Writable({
    write(chunk, _encoding, done) {
      text += chunk;
      done();
    },
  });
  const input = Readable.from([Buffer.from(lines.join("\n"))]);
  const complete = await runBatch(input, output, { ...LIMITS, ...limits });
  const results = text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { complete, results };
}
const finding = (result: any, id: string) =>
  result.findings.find((item: any) => item.id === id);

test("--batch writes one result per page, in order", () => {
  const input = `${page()}\nnot json\n\n${page({ url: "https://example.com/b", html: "" })}\n`;
  const result = spawnSync(process.execPath, [cli, "--batch"], { input, encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  const lines = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((item) => item.line), [1, 2, 4]);
  assert.equal(lines[0].url, "https://example.com/");
  assert.equal(lines[0].score, 100);
  assert.deepEqual(lines[1], { line: 2, error: "not valid JSON" });
  assert.equal(lines[2].url, "https://example.com/b");
  assert.ok(lines[2].score < 100);
});

test("--batch takes no other options", () => {
  for (const args of [["--markdown"], ["--timeout", "5"], ["page.html"], ["--json"], ["--min-score", "80"]]) {
    const result = spawnSync(process.execPath, [cli, "--batch", ...args], {
      input: page(),
      encoding: "utf8",
    });
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /^headgrade: --batch/);
    assert.equal(result.stdout, "");
  }
});

test("--batch makes no requests", async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.end();
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const child = spawn(process.execPath, [cli, "--batch"]);
  let text = "";
  child.stdout.on("data", (chunk) => (text += chunk));
  child.stdin.end(
    page({
      url: `${site}/`,
      html: `<link rel="canonical" href="${site}/"><meta property="og:image" content="${site}/a.png"><img src="${site}/b.png">`,
    }),
  );
  const status = await new Promise((resolve) => child.once("close", resolve));
  server.close();
  assert.equal(status, 0);
  assert.equal(finding(JSON.parse(text), "og-image").status, "pass");
  assert.equal(requests, 0);
});

test("bad input is an error for that line only", async () => {
  const bad = [
    "[]",
    "null",
    page({ url: "file:///etc/passwd" }),
    page({ url: "/etc/passwd" }),
    page({ url: undefined }),
    page({ html: 5 }),
    page({ html: undefined }),
    page({ robotsHeader: ["noindex"] }),
  ];
  const { results } = await batch([...bad, page()]);
  assert.equal(results.length, bad.length + 1);
  for (const result of results.slice(0, -1)) {
    assert.deepEqual(Object.keys(result), ["line", "error"]);
  }
  assert.equal(results.at(-1).score, 100);
});

test("the X-Robots-Tag header is checked, and null means none", async () => {
  const { results } = await batch([
    page({ robotsHeader: "noindex" }),
    page({ robotsHeader: null }),
  ]);
  assert.equal(finding(results[0], "indexable").status, "fail");
  assert.equal(finding(results[1], "indexable").status, "pass");
});

test("page text in messages is short and clean", async () => {
  const lang = `\u001b[31m\u202e\u0000${"x".repeat(299)}😀`;
  const { results } = await batch([
    page({ html: `<html lang="${"é".repeat(100_000)}">` }),
    page({ html: `<html lang="${lang}">` }),
    page({ html: '<html lang="\ud800">' }),
  ]);
  for (const result of results) {
    const { message } = finding(result, "lang");
    assert.match(message, /^Language code is not valid/);
    assert.ok([...message].length <= 300);
    assert.doesNotMatch(message, /[\u0000-\u001f\u202e]|\p{Surrogate}/u);
  }
});

test("Unicode line breaks do not split a result", () => {
  const breaks = "a\u0085b\u2028c\u2029d";
  const url = `https://example.com/${breaks}`;
  const result = spawnSync(process.execPath, [cli, "--batch"], {
    input: page({ url, html: `<html lang="${breaks}">` }),
    encoding: "utf8",
  });
  assert.doesNotMatch(result.stdout, /[\u0085\u2028\u2029]/);
  const data = JSON.parse(result.stdout);
  assert.equal(data.url, url);
  assert.match(finding(data, "lang").message, /\u2028c\u2029d$/);
});

test("a line over the limit is skipped without stopping the run", async () => {
  const { results } = await batch([page({ html: "a".repeat(5000) }), page({ html: "" })], {
    lineBytes: 1000,
  });
  assert.deepEqual(results[0], { line: 1, error: "line is larger than 1000 bytes" });
  assert.ok("score" in results[1]);
});

test("a run stops after the page limit", async () => {
  const { complete, results } = await batch([page(), page(), page()], { pages: 2 });
  assert.equal(complete, false);
  assert.equal(results.length, 2);
});

// Every closing tag makes the parser search all the open ones.
const slow = page({ html: "<b>".repeat(400_000) + "</i>".repeat(400_000) });

test("a slow page is stopped and the next one is still checked", async () => {
  const { results } = await batch([slow, page()], { pageMs: 1500 });
  assert.deepEqual(results[0], { line: 1, error: "took longer than 1.5s" });
  assert.equal(results[1].score, 100);
});

test("a page that needs too much memory is stopped", async () => {
  const tags = Array.from({ length: 200_000 }, (_, i) => `<meta name="k${i}" content="${i}">`);
  const { results } = await batch([page({ html: tags.join("") }), page()], { memoryMb: 16 });
  assert.deepEqual(results[0], { line: 1, error: "needed too much memory" });
  assert.equal(results[1].score, 100);
});
