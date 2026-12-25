import { stripVTControlCharacters } from "node:util";

/** Page text is untrusted, so it must not control the terminal or reorder text. */
export const safe = (text: string) =>
  stripVTControlCharacters(text).replace(
    /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    "",
  );

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const WIDE =
  /^(?:\p{Emoji_Presentation}|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|[\u3000-\u303f\uff01-\uff60\uffe0-\uffe6])|\ufe0f/u;

const characters = (text: string) =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);
const cell = (character: string) =>
  WIDE.test(character) ? 2 : /^[\p{Mn}\p{Cf}]+$/u.test(character) ? 0 : 1;

/** Terminal columns the text takes up. */
export const columns = (text: string) =>
  characters(text).reduce((sum, character) => sum + cell(character), 0);

export const pad = (text: string, width: number) =>
  text + " ".repeat(Math.max(0, width - columns(text)));

function cut(text: string, width: number): string {
  let out = "";
  let used = 0;
  for (const character of characters(text)) {
    used += cell(character);
    if (used > width) break;
    out += character;
  }
  return out;
}

/** Wrap to at most `max` lines, ending with an ellipsis if text is left over. */
export function wrap(text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let rest = text.trim();
  while (rest && lines.length < max) {
    if (columns(rest) <= width) {
      lines.push(rest);
      break;
    }
    if (lines.length === max - 1) {
      lines.push(`${cut(rest, width - 1).trimEnd()}…`);
      break;
    }
    let line = cut(rest, width);
    const space = line.lastIndexOf(" ");
    if (rest[line.length] !== " " && space > 0) line = line.slice(0, space);
    lines.push(line.trimEnd());
    rest = rest.slice(line.length).trimStart();
  }
  return lines;
}
