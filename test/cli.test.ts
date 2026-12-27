import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Tests run from build/test, two levels below the project.
const path = (file: string) =>
  fileURLToPath(new URL(`../../${file}`, import.meta.url));
const good = path("test/fixtures/good.html");
const poor = path("test/fixtures/poor.html");
const run = (...args: string[]) =>
  spawnSync(process.execPath, [path("build/src/cli.js"), ...args], {
    encoding: "utf8",
  });
const { version } = JSON.parse(readFileSync(path("package.json"), "utf8"));

test("--version prints the package version", () => {
  const result = run("--version");
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), version);
});

test("--help prints usage", () => {
  const result = run("--help");
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage/);
});

test("a good local file scores 100", () => {
  const result = run(good);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^100\/100$/m);
});

test("--json prints only JSON", () => {
  const result = run("--json", good);
  assert.equal(result.status, 0);
  const data = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(data), ["version", "target", "url", "score", "findings"]);
  assert.equal(data.version, version);
  assert.equal(data.target, good);
  assert.equal(data.url, null);
  assert.equal(data.score, 100);
  assert.deepEqual(Object.keys(data.findings[0]), ["id", "group", "status", "weight", "message"]);
});

test("--min-score sets the exit code and still prints the report", () => {
  const { score } = JSON.parse(run("--json", poor).stdout);
  assert.ok(score > 0 && score < 100);
  assert.equal(run("--min-score", String(score), poor).status, 0);
  const below = run("--min-score", String(score + 1), poor);
  assert.equal(below.status, 1);
  assert.match(below.stdout, /\/100/);
  assert.match(below.stderr, new RegExp(`${score} is below the minimum of ${score + 1}`));

  const json = run("--json", "--min-score", "100", poor);
  assert.equal(json.status, 1);
  assert.equal(JSON.parse(json.stdout).passed, false);
  assert.equal(JSON.parse(run("--json", "--min-score", "100", good).stdout).passed, true);
});

test("wrong commands and missing files exit with code 2", () => {
  for (const args of [
    ["--nope"],
    [],
    [good, poor],
    ["missing.html"],
    ["--min-score", "101", good],
    ["--min-score", "8.5", good],
    ["--min-score", "", good],
    ["--min-score=-1", good],
    ["--timeout", "0", good],
    ["--timeout=-5", good],
    ["--timeout", "abc", good],
    ["--timeout", "", good],
    ["--timeout", "Infinity", good],
    ["--timeout", "3601", good],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /^headgrade:/);
    assert.equal(result.stdout, "");
  }
});

test("--timeout accepts a positive number and appears in --help", () => {
  assert.equal(run("--timeout", "5", good).status, 0);
  assert.equal(run("--timeout", "0.5", good).status, 0);
  assert.match(run("--help").stdout, /--timeout/);
});

test("--markdown prints a Markdown report", () => {
  const result = run("--markdown", good);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^## Headgrade: 100\/100$/m);
  assert.match(result.stdout, /^### Social$/m);
  assert.equal(run("--markdown", "--min-score", "80", poor).status, 1);
  assert.equal(run("--markdown", "--json", good).status, 2);
  assert.match(run("--help").stdout, /--markdown/);
});

for (const format of [[], ["--markdown"]]) {
  const name = format.length ? "Markdown" : "text";
  test(`--problems filters ${name} findings without changing the score`, () => {
    const { score } = JSON.parse(run("--json", poor).stdout);
    const result = run("--problems", ...format, "--min-score", "100", poor);

    assert.equal(result.status, 1);
    assert.match(result.stdout, new RegExp(`${score}/100`));
    assert.match(result.stdout, /Title is 2 characters/);
    assert.match(result.stdout, /No meta description/);
    assert.doesNotMatch(result.stdout, /Page can be indexed/);
    assert.doesNotMatch(result.stdout, /No problems found/);
  });

  test(`--problems reports no problems in ${name}`, () => {
    const result = run("--problems", ...format, good);

    assert.equal(result.status, 0);
    assert.match(result.stdout, /100\/100/);
    assert.match(result.stdout, /No problems found/);
    assert.doesNotMatch(result.stdout, /Page can be indexed/);
  });
}

test("--problems is listed in help and rejects JSON and batch modes", () => {
  assert.match(run("--help").stdout, /--problems/);
  for (const option of ["--json", "--batch"]) {
    const result = run("--problems", option);
    assert.equal(result.status, 2);
    assert.match(result.stderr, new RegExp(`--problems.*${option}`));
    assert.equal(result.stdout, "");
  }
});
