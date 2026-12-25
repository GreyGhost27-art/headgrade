import { Parser } from "htmlparser2";
import type { Page } from "./types.js";

const clean = (text: string) => text.replace(/\s+/g, " ").trim();

export function parsePage(html: string): Page {
  const page: Page = {
    lang: undefined,
    charset: undefined,
    titles: [],
    meta: new Map(),
    canonicals: [],
    alternates: [],
    icons: [],
    h1s: [],
    jsonLd: [],
  };
  let svgDepth = 0;
  let templateDepth = 0;
  let title: string | undefined;
  let h1: string | undefined;
  let jsonLd: string | undefined;

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "template") templateDepth++;
        if (templateDepth > 0) return;
        if (name === "svg") svgDepth++;
        else if (name === "html") page.lang ??= attrs.lang?.trim();
        // An SVG <title> labels an image; it is not the page title.
        else if (name === "title" && svgDepth === 0) title = "";
        else if (name === "h1") h1 = "";
        else if (
          name === "script" &&
          /^\s*application\/ld\+json\s*(;|$)/i.test(attrs.type ?? "")
        ) {
          jsonLd = "";
        }
        else if (name === "img" && h1 !== undefined) h1 += ` ${attrs.alt ?? ""} `;
        else if (name === "meta") {
          const contentType =
            attrs["http-equiv"]?.trim().toLowerCase() === "content-type"
              ? /charset\s*=\s*["']?([^\s;"']+)/i.exec(attrs.content ?? "")?.[1]
              : undefined;
          page.charset ??= attrs.charset?.trim() || contentType;
          // One tag can carry both, such as name="description" with
          // property="og:description".
          const keys = [attrs.name, attrs.property]
            .map((key) => key?.trim().toLowerCase())
            .filter((key) => key !== undefined && key !== "");
          for (const key of new Set(keys as string[])) {
            const values = page.meta.get(key) ?? [];
            values.push(clean(attrs.content ?? ""));
            page.meta.set(key, values);
          }
        } else if (name === "link") {
          const rels = (attrs.rel ?? "").toLowerCase().split(/\s+/);
          if (rels.includes("canonical")) {
            page.canonicals.push((attrs.href ?? "").trim());
          }
          if (rels.includes("alternate") && attrs.hreflang !== undefined) {
            page.alternates.push({ lang: attrs.hreflang.trim(), href: (attrs.href ?? "").trim() });
          }
          if (rels.includes("icon")) {
            page.icons.push((attrs.href ?? "").trim());
          }
        }
      },
      ontext(text) {
        if (templateDepth > 0) return;
        if (jsonLd !== undefined) jsonLd += text;
        else if (title !== undefined) title += text;
        else if (h1 !== undefined && svgDepth === 0) h1 += text;
      },
      onclosetag(name) {
        if (name === "template") templateDepth = Math.max(0, templateDepth - 1);
        if (templateDepth > 0) return;
        if (name === "svg") svgDepth = Math.max(0, svgDepth - 1);
        else if (name === "script" && jsonLd !== undefined) {
          page.jsonLd.push(jsonLd);
          jsonLd = undefined;
        } else if (name === "title" && title !== undefined) {
          page.titles.push(clean(title));
          title = undefined;
        } else if (name === "h1" && h1 !== undefined) {
          page.h1s.push(clean(h1));
          h1 = undefined;
        }
      },
    },
    { decodeEntities: true },
  );
  parser.end(html);
  return page;
}
