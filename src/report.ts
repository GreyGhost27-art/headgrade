import { styleText } from "node:util";
import { safe } from "./text.js";
import type { Finding, Status } from "./types.js";

const MARK: Record<Status, [symbol: string, color: "green" | "yellow" | "red" | "blue"]> = {
  pass: ["✓", "green"],
  warn: ["!", "yellow"],
  fail: ["✗", "red"],
  info: ["i", "blue"],
};

export type Paint = (
  style: Parameters<typeof styleText>[0],
  text: string,
) => string;

export const painter = (color: boolean): Paint => (style, text) =>
  color ? styleText(style, text, { validateStream: false }) : text;

export function report(
  label: string,
  points: number,
  findings: Finding[],
  paint: Paint,
  card: string[] = [],
): string {
  const tone = points >= 90 ? "green" : points >= 70 ? "yellow" : "red";
  const lines = [
    "",
    `${paint("bold", "Headgrade")}  ${safe(label)}`,
    `${paint(["bold", tone], `${points}/100`)}`,
    ...(card.length > 0 ? ["", ...card] : []),
  ];
  if (findings.length === 0) lines.push("", "No problems found.");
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
