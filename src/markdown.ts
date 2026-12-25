import type { Finding } from "./types.js";

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");

export function markdown(label: string, points: number, findings: Finding[]): string {
  const rows = findings.map((f) => `| ${f.severity} | ${f.score}/${f.weight} | ${esc(f.id)} | ${esc(f.message)}${f.hint ? `<br>${esc(f.hint)}` : ""} |`);
  return [`## headgrade: ${esc(label)}`, "", `**Score: ${points}/100**`, "", "| Severity | Score | Check | Detail |", "| --- | ---: | --- | --- |", ...rows].join("\n");
}
