import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { load, loadImage, loadSiteFile, loadUrl } from "../src/fetch.js";

let base = "";
const png = Buffer.alloc(24);
png.write("\x89PNG\r\n\x1a\n", "latin1");
png.writeUInt32BE(1200, 16);
png.writeUInt32BE(630, 20);
const server = createServer((req, res) => {
  const html = { "content-type": "text/html" };
  switch (req.url) {
    case "/redirect":
      return res.writeHead(302, { location: "/ok" }).end();
    case "/ok":
      return res.writeHead(200, { ...html, "x-robots-tag": "noindex" }).end("<title>Hi</title>");
    case "/latin1":
      return res.writeHead(200, { "content-type": "text/html; charset=iso-8859-1" }).end(Buffer.from([0xe9]));
    case "/meta-charset":
      return res.writeHead(200, html).end(Buffer.concat([Buffer.from('<meta charset="iso-8859-1">'), Buffer.from([0xe9])]));
    case "/image.png":
      return res.writeHead(200, { "content-type": "image/png" }).end(png);
    case "/social":
      return res.writeHead(200, html).end(
        `<title>Demo</title><meta property="og:title" content="Demo card"><meta property="og:image" content="${base}/image.png">`,
      );
    case "/robots.txt":
      return res.writeHead(200, { "content-type": "text/plain" }).end("User-agent: GPTBot\nDisallow: /");
    case "/home-page.txt":
      return res.writeHead(200, html).end("<h1>Home</h1>");
    case "/busy.txt":
      return res.writeHead(429).end();
    case "/broken.txt":
      return res.writeHead(503).end();
    case "/json":
      return res.writeHead(200, { "content-type": "application/json" }).end("{}");
    case "/big":
      return res.writeHead(200, html).end("a".repeat(2000));
    case "/slow-headers":
      return;
    case "/slow-body":
      return void res.writeHead(200, html).write("<html>");
    default:
      return res.writeHead(404, html).end("missing");
  }
});

before(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test("follows redirects and keeps the final URL and robots header", async () => {
  const source = await load(`${base}/redirect`);
  assert.equal(source.url, `${base}/ok`);
  assert.equal(source.robotsHeader, "noindex");
  assert.equal(source.html, "<title>Hi</title>");
});

test("decodes the charset from the header or the meta tag", async () => {
  assert.equal((await load(`${base}/latin1`)).html, "é");
  assert.match((await load(`${base}/meta-charset`)).html, /é$/);
});

test("rejects bad responses with a clear message", async () => {
  await assert.rejects(load(`${base}/404`), /HTTP 404/);
  await assert.rejects(load(`${base}/json`), /not an HTML page/);
  await assert.rejects(loadUrl(`${base}/big`, { maxBytes: 1000 }), /larger than/);
  await assert.rejects(loadUrl(`${base}/slow-headers`, { timeoutMs: 100 }), /timed out/);
  await assert.rejects(loadUrl(`${base}/slow-body`, { timeoutMs: 100 }), /timed out/);
  await assert.rejects(load("http://127.0.0.1:1/"), /Could not load/);
});

for (const [code, message] of [
  ["ENOTFOUND", "No site found at example.invalid. Check the spelling."],
  ["ECONNREFUSED", "Could not connect to example.invalid:8080, or to a site it redirects to. Check that the server is running."],
  ["ECONNRESET", "Could not load http://example.invalid:8080/page: connection failed"],
]) {
  test(`explains a failed fetch with ${code}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      const cause = Object.assign(new Error("connection failed"), { code });
      throw new TypeError("fetch failed", { cause });
    });

    await assert.rejects(loadUrl("http://example.invalid:8080/page"), { message });
  });
}

test("names the redirect target when that is the site that does not exist", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    const cause = Object.assign(new Error("getaddrinfo ENOTFOUND gone.invalid"), {
      code: "ENOTFOUND",
      hostname: "gone.invalid",
    });
    throw new TypeError("fetch failed", { cause });
  });

  await assert.rejects(loadUrl("http://example.invalid/"), {
    message: "No site found at gone.invalid. Check the spelling.",
  });
});

test("a missing file suggests adding https://", async () => {
  await assert.rejects(load("example.com"), /include https/);
});

test("loads the preview image or explains why not", async () => {
  assert.deepEqual(await loadImage(`${base}/image.png`), {
    state: "loaded",
    size: { width: 1200, height: 630 },
  });
  const missing = await loadImage(`${base}/missing.png`);
  assert.equal(missing.state, "failed");
  assert.match(missing.state === "failed" ? missing.reason : "", /HTTP 404/);
});

test("the command prints the card and the checks", async () => {
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  // Not spawnSync: that would block the server in this process.
  const { stdout } = await promisify(execFile)(process.execPath, [cli, `${base}/social`]);
  assert.match(stdout, /image 1200 × 630/);
  assert.match(stdout, /│ Demo card +│/);
  assert.match(stdout, /Preview image loads at 1200 × 630/);
  assert.match(stdout, /AI search allowed: OAI-SearchBot, Claude-SearchBot, PerplexityBot/);
  assert.match(stdout, /AI training allowed: ClaudeBot, Google-Extended; blocked: GPTBot/);
  assert.match(stdout, /\d+\/100/);
});

test("--timeout accepts decimals and stops slow requests", async () => {
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const run = (...args: string[]) => promisify(execFile)(process.execPath, [cli, ...args]);
  // 16.1 * 1000 is not a whole number of milliseconds.
  const { stdout } = await run("--timeout", "16.1", `${base}/social`);
  assert.match(stdout, /Preview image loads at 1200 × 630/);
  await assert.rejects(run("--timeout", "0.1", `${base}/slow-headers`), {
    code: 2,
    stderr: /timed out after 0\.1s/,
  });
});

test("tells a missing site file from one that could not be read", async () => {
  const state = async (name: string) => (await loadSiteFile(name, `${base}/a/b`)).state;
  assert.equal(await state("robots.txt"), "found");
  assert.equal(await state("nothing.txt"), "missing");
  assert.equal(await state("home-page.txt"), "missing");
  assert.equal(await state("busy.txt"), "unavailable");
  assert.equal(await state("broken.txt"), "unavailable");
});
