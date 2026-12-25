#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { load, LoadError } from "./fetch.js";
import { parsePage } from "./parse.js";
import { report } from "./report.js";
import { checkBasics } from "./rules/basics.js";
import { score } from "./score.js";

const HELP = `headgrade: grade a page's meta tags from the command line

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
    const findings = checkBasics(parsePage(source.html), source);
    process.stdout.write(
      report(source.label, score(findings), findings, useColor()),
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
