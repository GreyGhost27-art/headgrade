import { stripVTControlCharacters, styleText } from "node:util";
import type { Finding, Status } from "./types.js";

const MARK: Record<Status, [symbol: string, color: "green" | "yellow" | "red" | "blue"]> = {
  pass: ["✓", "green"],
  warn: ["!", "yellow"],
  fail: ["✗", "red"],
  info: ["i", "blue"],
};

/** Page text is untrusted, so it must not be able to control the terminal. */
const safe = (text: string) =>
  stripVTControlCharacters(text).replace(/[\u0000-\u001f\u007f-\u009f]/g, "");

export function report(
  label: string,
  points: number,
  findings: Finding[],
  color: boolean,
): string {
  const paint = (style: Parameters<typeof styleText>[0], text: string) =>
    color ? styleText(style, text, { validateStream: false }) : text;
  const tone = points >= 90 ? "green" : points >= 70 ? "yellow" : "red";
  const lines = [
    "",
    `${paint("bold", "Headgrade")}  ${safe(label)}`,
    `${paint(["bold", tone], `${points}/100`)}`,
  ];
  let group = "";
  for (const finding of findings) {
    if (finding.group !== group) {
      group = finding.group;
      lines.push("", paint("bold", group));
    }
    const [symbol, tint] = MARK[finding.status];
    lines.push(`  ${paint(tint, symbol)} ${safe(finding.message)}`);
    if (finding.fix) lines.push(`    ${paint("dim", safe(finding.fix))}`);
  }
  return `${lines.join("\n")}\n\n`;
}
