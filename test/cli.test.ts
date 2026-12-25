import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("--version prints the package version", () => {
  const pkg = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  const result = run("--version");
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), pkg.version);
});

test("--help prints usage", () => {
  const result = run("--help");
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage/);
});

test("an unknown option exits with code 2", () => {
  const result = run("--nope");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /headgrade:/);
});
