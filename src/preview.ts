import { columns, pad, safe, wrap } from "./text.js";
import type { ImageResult, Page, Source } from "./types.js";

export const firstMeta = (page: Page, ...names: string[]) => {
  for (const name of names) {
    const value = page.meta.get(name)?.find(Boolean);
    if (value) return value;
  }
  return undefined;
};

const INNER = 56;
const IMAGE_ROWS = 7;

/** Draw roughly what a chat app or social site shows for the link. */
export function preview(
  page: Page,
  source: Source,
  image: ImageResult | undefined,
  paint: (style: "bold" | "dim", text: string) => string,
): string[] {
  const title = firstMeta(page, "og:title", "twitter:title") ?? page.titles[0];
  const description = firstMeta(
    page,
    "og:description",
    "twitter:description",
    "description",
  );
  const address = source.url ?? firstMeta(page, "og:url") ?? page.canonicals[0];
  const site =
    address && URL.canParse(address) ? new URL(address).host : "local file";

  const row = (text: string, style?: "bold" | "dim") => {
    const padded = pad(text, INNER);
    return `│ ${style ? paint(style, padded) : padded} │`;
  };
  const picture = (label: string, fill: string) =>
    Array.from({ length: IMAGE_ROWS }, (_, index) => {
      if (index !== Math.floor(IMAGE_ROWS / 2)) {
        return `│${paint("dim", fill.repeat(INNER + 2))}│`;
      }
      const text = ` ${label} `;
      const space = INNER + 2 - columns(text);
      const left = Math.floor(space / 2);
      return `│${paint("dim", fill.repeat(left))}${text}${paint("dim", fill.repeat(space - left))}│`;
    });

  let art: string[];
  if (!image) art = picture("no preview image", " ");
  else if (image.state === "failed") art = picture("image did not load", " ");
  else if (image.state === "skipped") art = picture("image not loaded", "░");
  else if (image.size) {
    art = picture(`image ${image.size.width} × ${image.size.height}`, "░");
  } else art = picture("image, size unknown", "░");

  return [
    `╭${"─".repeat(INNER + 2)}╮`,
    ...art,
    `├${"─".repeat(INNER + 2)}┤`,
    ...wrap(safe(site), INNER, 1).map((line) => row(line, "dim")),
    ...wrap(safe(title ?? "(no title)"), INNER, 2).map((line) => row(line, "bold")),
    ...wrap(safe(description ?? ""), INNER, 2).map((line) => row(line)),
    `╰${"─".repeat(INNER + 2)}╯`,
  ];
}
