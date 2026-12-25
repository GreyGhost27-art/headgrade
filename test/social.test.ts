import assert from "node:assert/strict";
import { test } from "node:test";
import { imageSize } from "../src/image.js";
import { parsePage } from "../src/parse.js";
import { preview } from "../src/preview.js";
import { checkSocial } from "../src/rules/social.js";
import { columns, wrap } from "../src/text.js";
import type { ImageResult, Status } from "../src/types.js";

const og = (name: string, content: string) =>
  `<meta property="og:${name}" content="${content}">`;
const card = (type: string) => `<meta name="twitter:card" content="${type}">`;
const GOOD = {
  title: og("title", "Title"),
  description: og("description", "Description"),
  image: og("image", "https://example.com/a.png"),
  imageAlt: og("image:alt", "Example preview image"),
  url: og("url", "https://example.com/"),
  card: card("summary_large_image"),
  extra: "",
};
const loaded = (width: number, height: number): ImageResult => ({
  state: "loaded",
  size: { width, height },
});

const page = (parts: Partial<typeof GOOD>) =>
  parsePage(Object.values({ ...GOOD, ...parts }).join(""));

test("a good page passes every social check", () => {
  const findings = checkSocial(page({}), loaded(1200, 630));
  assert.deepEqual(findings.filter((f) => f.status !== "pass"), []);
});

const cases: [string, string, Status, Partial<typeof GOOD>, ImageResult?][] = [
  ["falls back to title", "og-title", "warn", { title: "<title>Hi</title>" }],
  ["no title at all", "og-title", "fail", { title: "" }],
  ["falls back to description", "og-description", "warn", { description: '<meta name="description" content="Hi">' }],
  ["no description at all", "og-description", "fail", { description: "" }],
  ["name and property on one tag", "og-description", "pass", { description: '<meta name="description" property="og:description" content="Hi">' }],
  ["missing", "og-image", "fail", { image: "" }],
  ["relative", "og-image", "fail", { image: og("image", "/a.png") }],
  ["og:image:url", "og-image", "pass", { image: og("image:url", "https://example.com/a.png") }],
  ["did not load", "og-image", "fail", {}, { state: "failed", reason: "HTTP 404" }],
  ["local file", "og-image", "pass", {}, { state: "skipped" }],
  ["unreadable format", "og-image", "warn", {}, { state: "loaded", size: undefined }],
  ["tiny", "og-image", "fail", {}, loaded(1200, 199)],
  ["small", "og-image", "warn", {}, loaded(599, 315)],
  ["smallest large size", "og-image", "pass", {}, loaded(600, 315)],
  ["square on a large card", "og-image", "warn", {}, loaded(1200, 1200)],
  ["square on a small card", "og-image", "pass", { card: card("summary") }, loaded(1200, 1200)],
  ["missing", "og-image-alt", "warn", { imageAlt: "" }],
  ["empty", "og-image-alt", "warn", { imageAlt: og("image:alt", "   ") }],
  ["set", "og-image-alt", "pass", {}],
  ["only twitter:image:alt", "og-image-alt", "pass", { imageAlt: '<meta name="twitter:image:alt" content="Example">' }],
  ["present with og:image:url", "og-image-alt", "pass", { image: og("image:url", "https://example.com/a.png") }],
  ["missing", "og-url", "warn", { url: "" }],
  ["relative", "og-url", "warn", { url: og("url", "/") }],
  ["same as canonical", "og-url", "pass", { extra: '<link rel="canonical" href="https://example.com">' }],
  ["different from canonical", "og-url", "warn", { extra: '<link rel="canonical" href="https://example.com/other">' }],
  ["relative canonical", "og-url", "pass", { extra: '<link rel="canonical" href="/">' }],
  ["missing", "x-card", "warn", { card: "" }],
  ["unknown", "x-card", "warn", { card: card("huge") }],
];
for (const [name, id, status, parts, image = loaded(1200, 630)] of cases) {
  test(`${id}: ${name}`, () => {
    const finding = checkSocial(page(parts), image).find((f) => f.id === id);
    assert.equal(finding?.status, status, finding?.message);
    if (status !== "pass") assert.ok(finding?.fix);
  });
}

test("og-image-alt: skipped when there is no og:image", () => {
  const findings = checkSocial(page({ image: "", imageAlt: "" }), undefined);
  assert.equal(findings.find((f) => f.id === "og-image-alt"), undefined);
});

test("reads image sizes from each format", () => {
  const png = Buffer.alloc(24);
  png.write("\x89PNG\r\n\x1a\n", "latin1");
  png.writeUInt32BE(1200, 16);
  png.writeUInt32BE(630, 20);
  const gif = Buffer.from("GIF89a\xb0\x04\x76\x02", "latin1");
  const webp = (kind: string) => {
    const data = Buffer.alloc(30);
    data.write(`RIFF\0\0\0\0WEBP${kind}`, "latin1");
    return data;
  };
  const vp8x = webp("VP8X");
  vp8x.writeUIntLE(1199, 24, 3);
  vp8x.writeUIntLE(629, 27, 3);
  const vp8l = webp("VP8L");
  vp8l.writeUInt32LE((1199 | (629 << 14)) >>> 0, 21);
  const vp8 = webp("VP8 ");
  vp8.writeUInt16LE(1200, 26);
  vp8.writeUInt16LE(630, 28);
  // An APP0 block, a padding byte, then a progressive start of frame.
  const jpeg = Buffer.from("ffd8ffe000040000ffffc2001108027604b0", "hex");
  for (const data of [png, gif, vp8x, vp8l, vp8, jpeg]) {
    assert.deepEqual(imageSize(data), { width: 1200, height: 630 });
  }
  for (const data of [png.subarray(0, 18), jpeg.subarray(0, 12), Buffer.from("<svg/>"), Buffer.alloc(0)]) {
    assert.equal(imageSize(data), undefined);
  }
});

test("wraps and shortens text by terminal width", () => {
  assert.deepEqual(wrap("one two three", 7, 3), ["one two", "three"]);
  assert.deepEqual(wrap("one two three", 7, 1), ["one tw…"]);
  assert.deepEqual(wrap("abcdefghij", 4, 2), ["abcd", "efg…"]);
  assert.deepEqual(wrap("", 7, 2), []);
  assert.equal(columns("日本🎉é"), 7);
});

test("every preview row lines up, even with wide or hostile text", () => {
  const titles = ["Plain", "日本語のとても長いタイトル".repeat(6), "🎉 Party ❤️ 👩‍💻", "x\u202eevil\u001b[2J", ""];
  const images = [undefined, loaded(1200, 630), { state: "failed", reason: "x" }] as const;
  for (const title of titles) {
    for (const image of images) {
      const rows = preview(
        page({ title: og("title", title), description: og("description", "word ".repeat(60)) }),
        { url: "https://example.com/", label: "", html: "", robotsHeader: undefined },
        image,
        (_, text) => text,
      );
      assert.deepEqual([...new Set(rows.map(columns))], [60]);
      assert.doesNotMatch(rows.join(""), /[\u001b\u202e]/);
    }
  }
});
