import { parentPort } from "node:worker_threads";
import { parsePage } from "./parse.js";
import { checkBasics } from "./rules/basics.js";
import { checkSocial } from "./rules/social.js";
import { checkStructured } from "./rules/structured.js";
import { score } from "./score.js";
import { safe } from "./text.js";
import type { Finding, Source } from "./types.js";

// This file and its imports must not load pages or open files. The caller
// does that, with its own protection.

export type Outcome =
  | { url: string; score: number; findings: Finding[] }
  | { error: string };

const MAX_MESSAGE = 300;

/** Messages can quote the page, which can hold anything at any length. */
function tidy(message: string): string {
  const text = safe(message.slice(0, MAX_MESSAGE * 4));
  const characters = [...text];
  const short =
    characters.length > MAX_MESSAGE
      ? `${characters.slice(0, MAX_MESSAGE - 1).join("")}…`
      : text;
  // Half of a surrogate pair is not valid text, and some databases reject it.
  return Buffer.from(short).toString();
}

function check(line: string): Outcome {
  let input: unknown;
  try {
    input = JSON.parse(line);
  } catch {
    return { error: "not valid JSON" };
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { error: "not a JSON object" };
  }
  const { url, html, robotsHeader } = input as Record<string, unknown>;
  if (typeof url !== "string" || !/^https?:\/\//i.test(url) || !URL.canParse(url)) {
    return { error: "url must be a full http or https address" };
  }
  if (typeof html !== "string") return { error: "html must be text" };
  if (robotsHeader !== undefined && robotsHeader !== null && typeof robotsHeader !== "string") {
    return { error: "robotsHeader must be text" };
  }

  const source: Source = { url, label: url, html, robotsHeader: robotsHeader ?? undefined };
  const page = parsePage(html);
  const findings = [
    ...checkBasics(page, source),
    ...checkSocial(page, { state: "skipped" }),
    ...checkStructured(page),
  ];
  return {
    url,
    score: score(findings),
    findings: findings.map((finding) => ({ ...finding, message: tidy(finding.message) })),
  };
}

parentPort!.on("message", (line: string) => {
  let outcome: Outcome;
  try {
    outcome = check(line);
  } catch {
    outcome = { error: "the page could not be checked" };
  }
  parentPort!.postMessage(outcome);
});
