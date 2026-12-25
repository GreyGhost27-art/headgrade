import assert from "node:assert/strict";
import { test } from "node:test";
import { markdown } from "../src/markdown.js";
import type { Finding } from "../src/types.js";

const finding = (message: string, group = "Basics", fix?: string): Finding => ({
  id: "title",
  group,
  status: "warn",
  weight: 20,
  message,
  ...(fix && { fix }),
});

test("prints the address, the score and a table for each group", () => {
  const text = markdown("https://example.com/", 85, [
    finding("Title is short", "Basics", "Write a longer title."),
    finding("No og:url", "Social"),
  ]);
  assert.equal(
    text,
    `## Headgrade: 85/100

\`https://example.com/\`

### Basics

| Status | Result | Fix |
|---|---|---|
| ! Warning | \`Title is short\` | \`Write a longer title.\` |

### Social

| Status | Result | Fix |
|---|---|---|
| ! Warning | \`No og:url\` |  |
`,
  );
});

test("page text cannot leave its table cell", () => {
  const row = (message: string) =>
    markdown("page", 0, [finding(message)]).trimEnd().split("\n").at(-1);
  assert.equal(row("a | b\nc"), "| ! Warning | `a \\| b c` |  |");
  assert.equal(row("a\\|b"), "| ! Warning | `a\\ \\|b` |  |");
  assert.equal(row("`<img>` @someone"), "| ! Warning | `` `<img>` @someone `` |  |");
  assert.equal(row("a ``` b"), "| ! Warning | ```` a ``` b ```` |  |");
});
