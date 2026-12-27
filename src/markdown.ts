import { safe } from "./text.js";
import type { Finding, Status } from "./types.js";

const LABEL: Record<Status, string> = {
  pass: "✓ Pass",
  warn: "! Warning",
  fail: "✗ Fail",
  info: "i Info",
};

/**
 * Page text is untrusted. Inside a code span it cannot add links, HTML or
 * mentions, so only backticks and table separators need care.
 */
function code(text: string): string {
  const clean = safe(text.replace(/\s+/g, " "))
    .trim()
    // Keep a backslash from cancelling the escape on the separator after it.
    .replace(/\\\|/g, "\\ |")
    .replace(/\|/g, "\\|");
  if (!clean) return "";
  const longest = Math.max(0, ...(clean.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return longest > 0 ? `${fence} ${clean} ${fence}` : `${fence}${clean}${fence}`;
}

export function markdown(label: string, points: number, findings: Finding[]): string {
  const lines = [`## Headgrade: ${points}/100`, "", code(label)];
  if (findings.length === 0) lines.push("", "No problems found.");
  let group = "";
  for (const finding of findings) {
    if (finding.group !== group) {
      group = finding.group;
      lines.push("", `### ${group}`, "", "| Status | Result | Fix |", "|---|---|---|");
    }
    lines.push(
      `| ${LABEL[finding.status]} | ${code(finding.message)} | ${code(finding.fix ?? "")} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}
