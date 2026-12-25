import type { Finding } from "./types.js";

/** Pass earns full points, warn earns half, fail earns none. */
export function score(findings: Finding[]): number {
  let earned = 0;
  let possible = 0;
  for (const { status, weight } of findings) {
    if (status === "info") continue;
    possible += weight;
    if (status === "pass") earned += weight;
    else if (status === "warn") earned += weight / 2;
  }
  return possible === 0 ? 0 : Math.round((earned / possible) * 100);
}
