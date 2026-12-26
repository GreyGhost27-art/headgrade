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

const articleTypes = new Set(["Article", "NewsArticle", "BlogPosting"]);

type ArticleDate = { day: string } & (
  | { precision: "date" }
  | { precision: "local" | "zoned"; timestamp: number }
);

function articleDate(value: unknown): ArticleDate | undefined {
  if (typeof value !== "string") return;
  const match =
    /^(\d{4}-\d{2}-\d{2})(?:T((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
  if (!match || match[0] !== value) return;
  const [, day, time, zone] = match;
  const midnight = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== day) return;
  if (!time) return { day, precision: "date" };
  const timestamp = Date.parse(`${day}T${time}${zone ?? "Z"}`);
  if (Number.isFinite(timestamp)) return { day, timestamp, precision: zone ? "zoned" : "local" };
}

function articleDateProblems(node: Node, now: Date): string[] {
  const problems: string[] = [];
  // A date without a time zone is only in the future once it is past today everywhere (UTC+14).
  const today = new Date(now.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const read = (key: "datePublished" | "dateModified") => {
    const value = node[key];
    if (value === undefined) {
      if (key === "datePublished") problems.push("Missing datePublished");
      return;
    }
    const date = articleDate(value);
    if (!date) problems.push(`${key} is not a valid date`);
    else if (date.precision === "zoned" ? date.timestamp > now.getTime() : date.day > today) {
      problems.push(`${key} is in the future`);
    }
    return date;
  };
  const published = read("datePublished");
  const modified = read("dateModified");
  // Values of different precision can differ by a day without being wrong.
  if (published && modified && published.precision === modified.precision) {
    const earlier =
      published.precision !== "date" && modified.precision !== "date"
        ? modified.timestamp < published.timestamp
        : modified.day < published.day;
    if (earlier) problems.push("dateModified is earlier than datePublished");
  }
  return problems;
}

/** Items a block describes. An item with only an @id refers to another one. */
function items(node: Node): unknown[] {
  if (!("@graph" in node)) return [node];
  return list(node["@graph"]).filter(
    (item) => !(isNode(item) && Object.keys(item).join() === "@id"),
  );
}

export function checkStructured(page: Page, now = new Date()): Finding[] {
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
  const articleProblems = described
    .filter(isNode)
    .filter((node) =>
      types(node).some((type) => articleTypes.has(type.replace(/^https?:\/\/(www\.)?schema\.org\//i, ""))),
    )
    .flatMap((node) => articleDateProblems(node, now));
  if (articleProblems.length > 0) {
    findings.push({
      id: "article-dates",
      group,
      status: "info",
      weight: 0,
      message: [...new Set(articleProblems)].join(". "),
      fix: "Use ISO 8601 dates for articles and include a time zone when giving the time.",
    });
  }
  return findings;
}
