interface Rule {
  allow: boolean;
  pattern: string;
}

/** Rules by lowercase crawler name. Groups for the same name are combined. */
export type Robots = Map<string, Rule[]>;

/** Parse robots.txt as described in RFC 9309. */
export function parseRobots(text: string): Robots {
  const robots: Robots = new Map();
  let names: string[] = [];
  let inRules = false;

  for (const raw of text.replace(/^\ufeff/, "").split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "");
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      // Consecutive user-agent lines share the rules that follow them.
      if (inRules) names = [];
      inRules = false;
      const name = value.split(/[/\s]/)[0]!.toLowerCase();
      if (!name) continue;
      names.push(name);
      if (!robots.has(name)) robots.set(name, []);
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
      if (!value) continue; // An empty rule matches nothing.
      for (const name of names) {
        robots.get(name)!.push({ allow: key === "allow", pattern: normalize(value) });
      }
    }
  }
  return robots;
}

/** Give equivalent percent-encoded paths the same spelling. */
function normalize(path: string): string {
  return path
    .replace(/[^\x00-\x7f]+/g, (text) => encodeURIComponent(text))
    .replace(/%[0-9a-f]{2}/gi, (code) => {
      const character = String.fromCharCode(parseInt(code.slice(1), 16));
      return /[\w.~-]/.test(character) ? character : code.toUpperCase();
    });
}

/**
 * Match a pattern with * and a trailing $. This avoids building a regular
 * expression, which a hostile robots.txt could make very slow.
 */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = parts.shift()!;
  if (!path.startsWith(first)) return false;
  if (parts.length === 0) return !anchored || path.length === first.length;

  let at = first.length;
  const last = anchored ? parts.pop()! : undefined;
  for (const part of parts) {
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return last === undefined || (path.length - last.length >= at && path.endsWith(last));
}

/** Whether a crawler may fetch the URL. The longest rule wins, then allow. */
export function isAllowed(robots: Robots, crawler: string, url: string): boolean {
  const { pathname, search } = new URL(url);
  const path = normalize(pathname + search);
  // A named group replaces the * group instead of adding to it.
  const rules = robots.get(crawler.toLowerCase()) ?? robots.get("*") ?? [];
  let best: Rule | undefined;
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    const longer = rule.pattern.length - (best?.pattern.length ?? -1);
    if (longer > 0 || (longer === 0 && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}
