import { firstMeta } from "../preview.js";
import type { Finding, ImageResult, Page, Status } from "../types.js";

type Result = [status: Status, message: string, fix?: string];

const isWebUrl = (text: string) =>
  URL.canParse(text) && /^https?:$/.test(new URL(text).protocol);

function ogTitle(page: Page): Result {
  if (firstMeta(page, "og:title")) return ["pass", "Social title is set"];
  const fix = 'Add <meta property="og:title" content="...">.';
  return page.titles[0]
    ? ["warn", "No og:title, so apps have to fall back to the page title", fix]
    : ["fail", "No og:title or page title for link previews", fix];
}

function ogDescription(page: Page): Result {
  if (firstMeta(page, "og:description")) {
    return ["pass", "Social description is set"];
  }
  const fix = 'Add <meta property="og:description" content="...">.';
  return firstMeta(page, "description")
    ? ["warn", "No og:description, so apps have to fall back to the meta description", fix]
    : ["fail", "No description for link previews", fix];
}

function ogImage(page: Page, image: ImageResult | undefined): Result {
  const address = firstMeta(page, "og:image", "og:image:url", "og:image:secure_url");
  if (!address) {
    return [
      "fail",
      "No og:image, so links may show without a picture",
      'Add <meta property="og:image" content="https://..."> at 1200 × 630.',
    ];
  }
  if (!isWebUrl(address)) {
    return [
      "fail",
      `Preview image is not a full web address: ${address}`,
      "Use the whole URL, including https://.",
    ];
  }
  if (!image || image.state === "skipped") {
    return ["pass", "Preview image is set (not loaded for a local file)"];
  }
  if (image.state === "failed") {
    return ["fail", `Preview image did not load: ${image.reason}`, "Check that the image is public."];
  }
  if (!image.size) {
    return [
      "warn",
      "Preview image is not a readable PNG, JPEG, GIF or WebP",
      "Use one of those formats. Many apps ignore others, such as SVG.",
    ];
  }
  const { width, height } = image.size;
  const size = `${width} × ${height}`;
  if (width < 200 || height < 200) {
    return ["fail", `Preview image is too small: ${size}`, "Use 1200 × 630."];
  }
  if (width < 600 || height < 315) {
    return [
      "warn",
      `Preview image is small: ${size}`,
      "Use 1200 × 630 so apps can show a large preview.",
    ];
  }
  const ratio = width / height;
  const smallCard = firstMeta(page, "twitter:card")?.toLowerCase() === "summary";
  if (!smallCard && (ratio < 1.6 || ratio > 2.2)) {
    return [
      "warn",
      `Preview image may be cropped: ${size}`,
      "Large previews are about twice as wide as they are tall. Use 1200 × 630.",
    ];
  }
  return ["pass", `Preview image loads at ${size}`];
}

function ogImageAlt(page: Page): Result | undefined {
  if (!firstMeta(page, "og:image", "og:image:url", "og:image:secure_url")) {
    return undefined;
  }
  if (firstMeta(page, "og:image:alt")) {
    return ["pass", "Preview image alt text is set"];
  }
  return [
    "warn",
    "No og:image:alt for the preview image",
    'Add <meta property="og:image:alt" content="..."> describing the image.',
  ];
}

function ogUrl(page: Page): Result {
  const address = firstMeta(page, "og:url");
  if (!address) {
    return ["warn", "No og:url", 'Add <meta property="og:url" content="https://...">.'];
  }
  const canonical = page.canonicals[0];
  const norm = (u: string) => { try { const x = new URL(u); x.hash = ""; x.pathname = x.pathname.replace(/\/$/, "") || "/"; return x.href; } catch { return u; } };
  if (isWebUrl(address) && canonical && norm(canonical) !== norm(address))
    return ["warn", `og:url (${address}) does not match the canonical URL (${canonical})`, "Make og:url and the canonical link the same URL."];
  return isWebUrl(address)
    ? ["pass", "Social URL is set"]
    : [
        "warn",
        `og:url is not a full web address: ${address}`,
        "Use the whole URL, including https://.",
      ];
}

function xCard(page: Page): Result {
  const card = firstMeta(page, "twitter:card");
  const fix = 'Add <meta name="twitter:card" content="summary_large_image">.';
  if (!card) return ["warn", "No X card type", fix];
  return ["summary", "summary_large_image", "app", "player"].includes(card.toLowerCase())
    ? ["pass", `X card type is ${card}`]
    : ["warn", `X card type is not recognized: ${card}`, fix];
}

const RULES: [
  id: string,
  weight: number,
  check: (page: Page, image: ImageResult | undefined) => Result | undefined,
][] = [
  ["og-title", 10, ogTitle],
  ["og-description", 10, ogDescription],
  ["og-image", 20, ogImage],
  ["og-image-alt", 5, ogImageAlt],
  ["og-url", 5, ogUrl],
  ["x-card", 5, xCard],
];

export function checkSocial(
  page: Page,
  image: ImageResult | undefined,
): Finding[] {
  const findings: Finding[] = [];
  for (const [id, weight, check] of RULES) {
    const result = check(page, image);
    if (!result) continue;
    const [status, message, fix] = result;
    findings.push({ id, group: "Social", status, weight, message, ...(fix && { fix }) });
  }
  return findings;
}
