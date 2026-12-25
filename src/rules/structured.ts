import type { Finding, Page } from "../types.js";

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

const hasSchemaContext = (node: Node) =>
  list(node["@context"]).some((context) => {
    const text = isNode(context) ? context["@vocab"] : context;
    return typeof text === "string" && /^https?:\/\/(www\.)?schema\.org\/?/i.test(text);
  });

const types = (node: Node) =>
  list(node["@type"]).filter((type): type is string => typeof type === "string" && type !== "");

/** Items a block describes. An item with only an @id refers to another one. */
function items(node: Node): unknown[] {
  if (!("@graph" in node)) return [node];
  return list(node["@graph"]).filter(
    (item) => !(isNode(item) && Object.keys(item).join() === "@id"),
  );
}

export function checkStructured(page: Page): Finding[] {
  const group = "Structured data";
  const syntax = { id: "json-ld", group, weight: 10 };
  if (page.jsonLd.length === 0) {
    return [
      {
        ...syntax,
        status: "warn",
        message: "No JSON-LD structured data",
        fix: "Describe what is on the page, such as an Organization, Article or Product.",
      },
    ];
  }

  const findings: Finding[] = [];
  const blocks: unknown[] = [];
  const errors: string[] = [];
  page.jsonLd.forEach((text, index) => {
    try {
      blocks.push(...list(JSON.parse(text)));
    } catch (error) {
      const reason = text.trim() ? (error as Error).message : "it is empty";
      errors.push(`block ${index + 1}: ${reason}`);
    }
  });
  const count = page.jsonLd.length;
  findings.push(
    errors.length > 0
      ? {
          ...syntax,
          status: "fail",
          message: `JSON-LD is not valid JSON (${errors.join("; ")})`,
          fix: "Correct the JSON. Search engines ignore a block they cannot read.",
        }
      : {
          ...syntax,
          status: "pass",
          message: `${count} JSON-LD ${count === 1 ? "block parses" : "blocks parse"}`,
        },
  );
  if (blocks.length === 0) return findings;

  const shape = { id: "json-ld-type", group, weight: 5 };
  const nodes = blocks.filter(isNode);
  const described = nodes.flatMap(items);
  const named = described.filter(isNode).flatMap(types);
  if (nodes.length < blocks.length || !nodes.every(hasSchemaContext)) {
    findings.push({
      ...shape,
      status: "fail",
      message: "A JSON-LD item has no schema.org @context",
      fix: 'Add "@context": "https://schema.org".',
    });
  } else if (
    described.length === 0 ||
    !described.every((item) => isNode(item) && types(item).length > 0)
  ) {
    findings.push({
      ...shape,
      status: "fail",
      message: "A JSON-LD item has no @type",
      fix: 'Add one, such as "@type": "Organization".',
    });
  } else {
    findings.push({
      ...shape,
      status: "pass",
      message: `Describes: ${[...new Set(named)].join(", ")}`,
    });
  }
  return findings;
}
