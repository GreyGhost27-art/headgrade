import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { loadMissingPage } from "../src/fetch.js";
import { checkSoft404 } from "../src/rules/crawlers.js";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
const good = fileURLToPath(new URL("../../test/fixtures/good.html", import.meta.url));
const run = (...args: string[]) => promisify(execFile)(process.execPath, [cli, ...args]);

async function site(t: TestContext, listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const cases: [status: number, message: RegExp, problem: boolean][] = [
  [404, /^A page that does not exist returns HTTP 404$/, false],
  [410, /^A page that does not exist returns HTTP 410$/, false],
  [200, /^Possible soft 404: .* returns HTTP 200$/, true],
  [403, /inconclusive.*HTTP 403/, false],
  [429, /inconclusive.*HTTP 429/, false],
  [503, /inconclusive.*HTTP 503/, false],
];
for (const [status, message, problem] of cases) {
  test(`soft-404: a missing page that returns ${status}`, async (t) => {
    const base = await site(t, (_, res) => res.writeHead(status).end("Page"));
    const finding = checkSoft404(await loadMissingPage(`${base}/a/b`));
    assert.match(finding.message, message);
    assert.equal(finding.fix !== undefined, problem);
    assert.equal(finding.status, "info");
    assert.equal(finding.weight, 0);
  });
}

test("soft-404: judges the final answer after a redirect", async (t) => {
  for (const [status, message] of [
    [200, /^Possible soft 404: .* redirects to http:\S+\/home, which returns HTTP 200$/],
    [404, /^A page that does not exist redirects to http:\S+\/home, which returns HTTP 404$/],
  ] as const) {
    const base = await site(t, (req, res) =>
      req.url === "/home"
        ? res.writeHead(status).end()
        : res.writeHead(302, { location: "/home" }).end(),
    );
    assert.match(checkSoft404(await loadMissingPage(base)).message, message);
  }
});

test("soft-404: a request that gets no answer is inconclusive", async (t) => {
  const base = await site(t, () => {});
  const finding = checkSoft404(await loadMissingPage(base, { timeoutMs: 100 }));
  assert.match(finding.message, /inconclusive: .* timed out after 0\.1s$/);
  assert.equal(finding.fix, undefined);
});

test("--soft-404 makes one extra request, only when it is on, and keeps the score", async (t) => {
  let requests: string[] = [];
  const base = await site(t, (req, res) => {
    requests.push(req.url!);
    res.writeHead(200, { "content-type": "text/html" }).end("<title>Home</title>");
  });
  const off = JSON.parse((await run("--json", `${base}/page`)).stdout);
  assert.deepEqual(requests.sort(), ["/llms.txt", "/page", "/robots.txt"]);
  assert.ok(!off.findings.some((f: { id: string }) => f.id === "soft-404"));

  requests = [];
  const on = JSON.parse((await run("--json", "--soft-404", `${base}/page`)).stdout);
  assert.equal(requests.length, 4);
  assert.equal(requests.filter((url) => /^\/headgrade-[\da-f-]{36}$/.test(url)).length, 1);
  assert.match(on.findings.at(-1).message, /^Possible soft 404/);
  assert.equal(on.score, off.score);
});

test("--soft-404 needs a URL and is listed in help", async () => {
  await assert.rejects(run("--soft-404", good), { code: 2, stdout: "", stderr: /--soft-404 needs a URL/ });
  await assert.rejects(run("--soft-404", "--batch"), { code: 2, stdout: "", stderr: /--batch/ });
  assert.match((await run("--help")).stdout, /--soft-404/);
});
