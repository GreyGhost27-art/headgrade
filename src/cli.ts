#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { load, loadImage, loadSiteFile, LoadError } from "./fetch.js";
import { parsePage } from "./parse.js";
import { firstMeta, preview } from "./preview.js";
import { painter, report } from "./report.js";
import { checkBasics } from "./rules/basics.js";
import { checkCrawlers } from "./rules/crawlers.js";
import { checkSocial } from "./rules/social.js";
import { checkStructured } from "./rules/structured.js";
import { score } from "./score.js";
import type { ImageResult, Page, Source } from "./types.js";

const HELP = `headgrade: grade a page's meta tags, link preview, structured data
and crawler access

Usage
  headgrade <url or HTML file>

Options
  -h, --help     Show this help
  -v, --version  Show the version

Examples
  headgrade https://example.com
  headgrade dist/index.html

Exit codes
  0  The page was graded
  2  The page could not be loaded, or the command was wrong
`;

function version(): string {
  const file = new URL("../../package.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

function useColor(): boolean {
  if (process.env.NO_COLOR) return false;
  return process.stdout.isTTY === true;
}

async function previewImage(
  page: Page,
  source: Source,
): Promise<ImageResult | undefined> {
  const address = firstMeta(page, "og:image", "og:image:url", "og:image:secure_url");
  if (!address) return undefined;
  // A local build may point at an image that is not published yet.
  if (!source.url) return { state: "skipped" };
  if (!/^https?:\/\//i.test(address) || !URL.canParse(address)) {
    return { state: "failed", reason: "not a full web address" };
  }
  return loadImage(address);
}

async function main(): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
    if (values.help) {
      process.stdout.write(HELP);
      return 0;
    }
    if (values.version) {
      process.stdout.write(`${version()}\n`);
      return 0;
    }
    const [target, ...extra] = positionals;
    if (!target || extra.length > 0) {
      process.stderr.write(`headgrade: give one URL or HTML file\n\n${HELP}`);
      return 2;
    }
    const source = await load(target);
    const page = parsePage(source.html);
    const { url } = source;
    const [image, crawlers] = await Promise.all([
      previewImage(page, source),
      // A local file has no site, so it has no robots.txt to check.
      url
        ? Promise.all([
            loadSiteFile("robots.txt", url),
            loadSiteFile("llms.txt", url),
          ]).then(([robots, llms]) => checkCrawlers(url, robots, llms))
        : [],
    ]);
    const findings = [
      ...checkBasics(page, source),
      ...checkSocial(page, image),
      ...checkStructured(page),
      ...crawlers,
    ];
    const paint = painter(useColor());
    const card = preview(page, source, image, paint);
    process.stdout.write(
      report(source.label, score(findings), findings, paint, card),
    );
    return 0;
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (error instanceof LoadError || code?.startsWith("ERR_PARSE_ARGS")) {
      process.stderr.write(`headgrade: ${message}\n`);
      return 2;
    }
    throw error;
  }
}

process.exitCode = await main();
