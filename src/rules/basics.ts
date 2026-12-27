import type { Finding, Page, Source, Status } from "../types.js";

type Result = [status: Status, message: string, fix?: string];

const length = (text: string) => [...text].length;

function title({ titles }: Page): Result {
  const text = titles[0];
  if (!text) {
    return ["fail", "The page has no title", "Add a <title> to the <head>."];
  }
  if (titles.length > 1) {
    return ["warn", `Found ${titles.length} <title> tags`, "Keep only one."];
  }
  const n = length(text);
  if (n < 10 || n > 60) {
    return [
      "warn",
      `Title is ${n} characters`,
      "Aim for 10 to 60 so it is descriptive and less likely to be cut off.",
    ];
  }
  return ["pass", `Title is ${n} characters`];
}

function description({ meta }: Page): Result {
  const values = meta.get("description") ?? [];
  const text = values[0];
  if (!text) {
    return [
      "fail",
      "No meta description",
      'Add <meta name="description" content="...">.',
    ];
  }
  if (values.length > 1) {
    return ["warn", `Found ${values.length} meta descriptions`, "Keep only one."];
  }
  const n = length(text);
  if (n < 50 || n > 160) {
    return [
      "warn",
      `Description is ${n} characters`,
      "Aim for 50 to 160 so search results can show it in full.",
    ];
  }
  return ["pass", `Description is ${n} characters`];
}

function canonical({ canonicals }: Page, { url }: Source): Result {
  const href = canonicals[0];
  if (!href) {
    return [
      "warn",
      "No canonical URL",
      'Add <link rel="canonical" href="..."> with the preferred address.',
    ];
  }
  if (new Set(canonicals).size > 1) {
    return ["fail", "Canonical URLs conflict", "Keep only one."];
  }
  if (!URL.canParse(href)) {
    return [
      "warn",
      `Canonical is not an absolute URL: ${href}`,
      "Use the full address, including https://.",
    ];
  }
  const target = new URL(href);
  if (!/^https?:$/.test(target.protocol)) {
    return ["fail", `Canonical is not a web address: ${href}`, "Use an https:// URL."];
  }
  if (url && target.host !== new URL(url).host) {
    return [
      "warn",
      `Canonical points to another host: ${target.host}`,
      "Check this is deliberate. Search engines may index that page instead.",
    ];
  }
  return ["pass", "Canonical URL is set"];
}

function validLanguage(tag: string): boolean {
  try {
    return Intl.getCanonicalLocales(tag).length === 1;
  } catch {
    return false;
  }
}

function lang(page: Page): Result {
  if (!page.lang) {
    return ["warn", "No page language", 'Add one, such as <html lang="en">.'];
  }
  if (validLanguage(page.lang)) return ["pass", `Language is ${page.lang}`];
  return [
    "warn",
    `Language code is not valid: ${page.lang}`,
    'Use a standard code, such as "en" or "pt-BR".',
  ];
}

function charset({ charset }: Page): Result {
  return charset
    ? ["pass", `Character set is declared (${charset})`]
    : [
        "warn",
        "No character set in the HTML; the server may still send one in the Content-Type header",
        'Add <meta charset="utf-8"> at the start of the <head>.',
      ];
}

function hreflang({ alternates }: Page): Result | undefined {
  if (!alternates.length) return;
  for (const { lang, href } of alternates) {
    if (lang.toLowerCase() !== "x-default" && !validLanguage(lang)) {
      return ["warn", `Invalid hreflang: ${lang || "(empty)"}`, 'Use a language tag such as "fr-CA", or "x-default".'];
    }
    if (!/^https?:\/\//i.test(href) || !URL.canParse(href)) {
      return ["warn", `The alternate for ${lang} has no absolute web URL`, "Use the full http:// or https:// address."];
    }
  }
  return ["pass", "Alternate language links have valid tags and absolute web URLs"];
}

function viewport({ meta }: Page): Result {
  const text = meta.get("viewport")?.[0];
  if (!text || !/(width|initial-scale)\s*=/i.test(text)) {
    return [
      "fail",
      "No mobile viewport",
      'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    ];
  }
  if (/user-scalable\s*=\s*(no|0)\b/i.test(text)) {
    return ["warn", "Viewport blocks zooming", "Remove user-scalable=no."];
  }
  // https://www.w3.org/WAI/standards-guidelines/act/rules/b4f0c3/
  const scale = /(?:^|[,;\s])maximum-scale\s*=\s*(\d+(?:\.\d*)?|\.\d+)(?=$|[,;\s])/i.exec(text);
  if (scale && Number(scale[1]) < 2) {
    return ["warn", "Viewport limits zooming", "Remove maximum-scale to allow zooming."];
  }
  return ["pass", "Mobile viewport is set"];
}

function h1({ h1s }: Page): Result {
  const filled = h1s.filter(Boolean);
  if (filled.length === 0) {
    return ["warn", "No H1 heading", "Add one <h1> that names the page."];
  }
  if (filled.length > 1) {
    return [
      "warn",
      `Found ${filled.length} H1 headings`,
      "One clear main heading is easier to follow.",
    ];
  }
  return ["pass", "One H1 heading"];
}

function appleTouchIcon({ appleTouchIcons }: Page): Result {
  if (appleTouchIcons.length) return ["info", `Apple touch icon: ${appleTouchIcons.join(", ")}`];
  return ["info", "No Apple touch icon link (devices may still find /apple-touch-icon.png at the site root)"];
}

function favicon({ icons }: Page): Result {
  const filled = icons.filter(Boolean);
  if (filled.length === 0) {
    return [
      "warn",
      "No favicon link found (browsers may still find /favicon.ico)",
      'Add <link rel="icon" href="/favicon.ico"> to the <head>.',
    ];
  }
  return ["pass", "Favicon is set"];
}

// Robots directives that take a value, so they are not mistaken for a crawler name.
const DIRECTIVES = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/i;

function indexable({ meta }: Page, { robotsHeader }: Source): Result {
  const blocks = (text: string) => /(^|[\s,])(noindex|none)(?=$|[\s,])/i.test(text);
  // A header can address one crawler ("otherbot: noindex"), so only count
  // directives that are unscoped or aimed at Googlebot.
  let scope = "";
  const header = (robotsHeader ?? "").split(",").some((part) => {
    const match = /^\s*([\w-]+)\s*:\s*(.*)$/.exec(part);
    if (match && !DIRECTIVES.test(match[1]!)) {
      scope = match[1]!.toLowerCase();
      part = match[2]!;
    }
    return (scope === "" || scope === "googlebot") && blocks(part);
  });
  const tag = ["robots", "googlebot"].some((name) => meta.get(name)?.some(blocks));
  if (tag || header) {
    return [
      "fail",
      `Search engines are told not to index this page (${tag ? "meta tag" : "X-Robots-Tag header"})`,
      "Remove noindex if the page should appear in search.",
    ];
  }
  return ["pass", "Page can be indexed"];
}

function snippet({ meta }: Page, { robotsHeader }: Source): Result | undefined {
  const values = [...(meta.get("robots") ?? []), ...(meta.get("googlebot") ?? [])];
  const header = robotsHeader;
  if (header) {
    let scope = "";
    for (const part of header.split(",")) {
      const token = part.trim().toLowerCase();
      const scoped = /^([a-z][a-z0-9_-]*):\s*(.+)$/.exec(token);
      if (scoped && !DIRECTIVES.test(scoped[1]!)) {
        scope = scoped[1] ?? "";
        if (scope === "googlebot") values.push(scoped[2] ?? "");
      } else if (!scope || scope === "googlebot") values.push(token);
    }
  }
  const directives = values.flatMap((v) =>
    v.toLowerCase().split(",").map((t) => t.trim()),
  );
  const limits = directives.flatMap((d) => /^max-snippet\s*:\s*(\d+)$/.exec(d)?.[1] ?? []).map(Number);
  // Google applies the most restrictive rule.
  const max = Math.min(...limits);
  if (directives.includes("nosnippet") || max === 0) {
    return [
      "info",
      "Snippet limits: nosnippet means search results show no text snippet for this page, which also limits AI Overviews and AI Mode.",
      "Remove nosnippet if a snippet is wanted.",
    ];
  }
  if (limits.length > 0) {
    return [
      "info",
      "Snippet limits: max-snippet:" + max + " caps the text snippet at " + max + " characters, which also limits AI Overviews and AI Mode.",
      "Raise or remove max-snippet if a longer snippet is wanted.",
    ];
  }
  return undefined;
}

function metaRefresh({ refreshUrl }: Page): Result | undefined {
  if (!refreshUrl) return;
  return ["info", `Meta refresh redirects to ${refreshUrl}`, "Use a server-side redirect instead."];
}

function appShell({ appShellWords }: Page): Result | undefined {
  if (appShellWords === undefined) return;
  const words = appShellWords === 1 ? "word" : "words";
  return [
    "info",
    `Possible JavaScript app shell with ${appShellWords} readable ${words} in the initial HTML`,
    "Render important content on the server or pre-render it so crawlers can read it without running JavaScript.",
  ];
}

const RULES: [id: string, weight: number, check: (page: Page, source: Source) => Result | undefined][] = [
  ["title", 20, title],
  ["description", 15, description],
  ["canonical", 10, canonical],
  ["lang", 5, lang],
  ["charset", 5, charset],
  ["hreflang", 5, hreflang],
  ["viewport", 10, viewport],
  ["h1", 10, h1],
  ["favicon", 5, favicon],
  ["apple-touch-icon", 0, appleTouchIcon],
  ["indexable", 30, indexable],
  ["snippet", 0, snippet],
  ["meta-refresh", 0, metaRefresh],
  ["app-shell", 0, appShell],
];

export function checkBasics(page: Page, source: Source): Finding[] {
  return RULES.flatMap(([id, weight, check]) => {
    const result = check(page, source);
    if (!result) return [];
    const [status, message, fix] = result;
    return [{ id, group: "Basics", status, weight, message, ...(fix && { fix }) }];
  });
}
