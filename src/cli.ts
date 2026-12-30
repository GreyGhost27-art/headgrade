#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { LIMITS, runBatch } from "./batch.js";
import { load, loadImage, loadMissingPage, loadSiteFile, LoadError } from "./fetch.js";
import { probeFirewall } from "./firewall.js";
import { markdown } from "./markdown.js";
import { parsePage } from "./parse.js";
import { firstMeta, preview } from "./preview.js";
import { painter, report } from "./report.js";
import { checkBasics } from "./rules/basics.js";
import { checkCrawlers, checkSoft404 } from "./rules/crawlers.js";
import { checkFirewall } from "./rules/firewall.js";
import { checkSocial } from "./rules/social.js";
import { checkStructured } from "./rules/structured.js";
import { score } from "./score.js";
import type { ImageResult, Page, Source } from "./types.js";

const HELP = `headgrade: grade a page's meta tags, link preview, structured data
and crawler access

Usage
  headgrade [options] <url or HTML file>
  headgrade --batch < pages.jsonl

Options
  --json         Print the result as JSON
  --markdown     Print the result as Markdown
  --problems     Show only warnings and failures in text or Markdown
  --min-score N  Exit with code 1 if the score is below N (0 to 100)
  --timeout N    Stop each request after N seconds (default 15, up to 3600)
  --soft-404     Request a random address to see if missing pages return 404
  --check-firewall
                 Also request the page using AI crawlers' names, to see if a
                 firewall may block them. Use it on sites you own or manage
  --batch        Check pages from standard input, without using the network
  -h, --help     Show this help
  -v, --version  Show the version

Examples
  headgrade https://example.com
  headgrade --min-score 80 dist/index.html

Exit codes
  0  The page was graded, and met --min-score if you set it
  1  The score is below --min-score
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
  options?: { timeoutMs: number },
): Promise<ImageResult | undefined> {
  const address = firstMeta(page, "og:image", "og:image:url", "og:image:secure_url");
  if (!address) return undefined;
  // A local build may point at an image that is not published yet.
  if (!source.url) return { state: "skipped" };
  if (!/^https?:\/\//i.test(address) || !URL.canParse(address)) {
    return { state: "failed", reason: "not a full web address" };
  }
  return loadImage(address, options);
}

async function main(): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
        json: { type: "boolean" },
        markdown: { type: "boolean" },
        problems: { type: "boolean" },
        "min-score": { type: "string" },
        timeout: { type: "string" },
        "soft-404": { type: "boolean" },
        "check-firewall": { type: "boolean" },
        batch: { type: "boolean" },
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
    if (values.problems && (values.json || values.batch)) {
      process.stderr.write("headgrade: --problems cannot be used with --json or --batch\n");
      return 2;
    }
    if (values.batch) {
      if (
        positionals.length > 0 ||
        values.json ||
        values.markdown ||
        values["soft-404"] ||
        values["check-firewall"] ||
        values["min-score"] !== undefined ||
        values.timeout !== undefined
      ) {
        process.stderr.write(
          "headgrade: --batch reads standard input and takes no other options\n",
        );
        return 2;
      }
      if (await runBatch(process.stdin, process.stdout)) return 0;
      process.stderr.write(`headgrade: stopped after ${LIMITS.pages} pages\n`);
      return 2;
    }
    if (values.json && values.markdown) {
      process.stderr.write("headgrade: use either --json or --markdown, not both\n");
      return 2;
    }
    const [target, ...extra] = positionals;
    if (!target || extra.length > 0) {
      process.stderr.write(`headgrade: give one URL or HTML file\n\n${HELP}`);
      return 2;
    }
    const minText = values["min-score"];
    const minimum = minText === undefined ? undefined : Number(minText);
    if (minimum !== undefined && (!/^\d{1,3}$/.test(minText!) || minimum > 100)) {
      process.stderr.write(
        "headgrade: --min-score must be a whole number from 0 to 100\n",
      );
      return 2;
    }
    const timeoutText = values.timeout;
    const timeoutSeconds = Number(timeoutText);
    if (timeoutText !== undefined && !(timeoutSeconds > 0 && timeoutSeconds <= 3600)) {
      process.stderr.write(
        "headgrade: --timeout must be a number of seconds above 0 and up to 3600\n",
      );
      return 2;
    }
    // Timers need whole milliseconds, and 16.1 * 1000 is not exactly 16100.
    const loadOptions =
      timeoutText === undefined
        ? undefined
        : { timeoutMs: Math.max(1, Math.round(timeoutSeconds * 1000)) };
    const source = await load(target, loadOptions);
    const { url } = source;
    if (values["soft-404"] && !url) {
      process.stderr.write("headgrade: --soft-404 needs a URL, not a file\n");
      return 2;
    }
    if (values["check-firewall"] && !url) {
      process.stderr.write("headgrade: --check-firewall needs a URL, not a file\n");
      return 2;
    }
    const page = parsePage(source.html);
    const [image, crawlers, soft404] = await Promise.all([
      previewImage(page, source, loadOptions),
      // A local file has no site, so it has no robots.txt to check.
      url
        ? Promise.all([
            loadSiteFile("robots.txt", url, loadOptions),
            loadSiteFile("llms.txt", url, loadOptions),
          ]).then(async ([robots, llms]) => [
            ...checkCrawlers(url, robots, llms),
            ...(values["check-firewall"]
              ? [checkFirewall(await probeFirewall({ ...source, url }, robots, loadOptions))]
              : []),
          ])
        : [],
      url && values["soft-404"]
        ? loadMissingPage(url, loadOptions).then((missing) => [checkSoft404(missing)])
        : [],
    ]);
    const findings = [
      ...checkBasics(page, source),
      ...checkSocial(page, image),
      ...checkStructured(page),
      ...crawlers,
      ...soft404,
    ];
    const points = score(findings);
    const passed = minimum === undefined || points >= minimum;
    const displayed = values.problems
      ? findings.filter(({ status }) => status === "warn" || status === "fail")
      : findings;
    if (values.json) {
      const result = {
        version: version(),
        target,
        url: url ?? null,
        score: points,
        ...(minimum !== undefined && { passed }),
        findings,
      };
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else if (values.markdown) {
      process.stdout.write(markdown(source.label, points, displayed));
    } else {
      const paint = painter(useColor());
      const card = values.problems ? [] : preview(page, source, image, paint);
      process.stdout.write(report(source.label, points, displayed, paint, card));
    }
    if (!passed) {
      process.stderr.write(
        `headgrade: ${points} is below the minimum of ${minimum}\n`,
      );
    }
    return passed ? 0 : 1;
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (error instanceof LoadError || code?.startsWith("ERR_PARSE_ARGS")) {
      process.stderr.write(`headgrade: ${message}\n`);
      return 2;
    }
    // Node would exit with 1 here, which means "below --min-score".
    process.stderr.write(`headgrade: unexpected error\n${(error as Error).stack}\n`);
    return 2;
  }
}

process.exitCode = await main();
