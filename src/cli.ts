#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const HELP = `headgrade: grade a page's meta tags, link previews and AI crawler access

Usage
  headgrade [options]

Options
  -h, --help     Show this help
  -v, --version  Show the version

Page checks are still in development.
`;

function version(): string {
  const file = new URL("../../package.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

function main(): number {
  try {
    const { values } = parseArgs({
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
    process.stdout.write(values.version ? `${version()}\n` : HELP);
    return 0;
  } catch (error) {
    process.stderr.write(`headgrade: ${(error as Error).message}\n`);
    return 2;
  }
}

process.exitCode = main();
