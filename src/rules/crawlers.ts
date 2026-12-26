import { isAllowed, parseRobots } from "../robots.js";
import type { Finding, SiteFile } from "../types.js";

// Purposes are from each company's own crawler documentation.
const SEARCH = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"];
const TRAINING = ["GPTBot", "ClaudeBot", "Google-Extended"];
const USER = ["ChatGPT-User", "Claude-User", "Perplexity-User"];

function access(label: string, crawlers: string[], allowed: (name: string) => boolean) {
  const yes = crawlers.filter(allowed);
  const no = crawlers.filter((name) => !yes.includes(name));
  const parts = [
    yes.length > 0 && `allowed: ${yes.join(", ")}`,
    no.length > 0 && `blocked: ${no.join(", ")}`,
  ].filter(Boolean);
  return { message: `${label} ${parts.join("; ")}`, blocked: no.length > 0 };
}

export function checkCrawlers(
  url: string,
  robotsFile: SiteFile,
  llmsFile: SiteFile,
): Finding[] {
  const group = "Crawlers";
  const google = { id: "googlebot", group, weight: 20 };
  const findings: Finding[] = [];

  if (robotsFile.state === "unavailable") {
    findings.push({
      ...google,
      status: "warn",
      message: `robots.txt could not be read: ${robotsFile.reason}`,
      fix: "Crawlers may stop visiting while robots.txt has a server error.",
    });
  } else {
    // With no robots.txt, everything is allowed.
    const robots = parseRobots(robotsFile.state === "found" ? robotsFile.text : "");
    const allowed = (name: string) => isAllowed(robots, name, url);
    findings.push(
      allowed("Googlebot")
        ? { ...google, status: "pass", message: "robots.txt allows Googlebot" }
        : {
            ...google,
            status: "fail",
            message: "robots.txt blocks Googlebot from this page",
            fix: "Remove the Disallow rule if the page should appear in search.",
          },
    );
    const info = { group, status: "info" as const, weight: 0 };
    const search = access("AI search", SEARCH, allowed);
    findings.push({
      ...info,
      id: "ai-search",
      message: search.message,
      ...(search.blocked && {
        fix: "Your choice. Blocking these can keep the page out of AI search answers.",
      }),
    });
    const training = access("AI training", TRAINING, allowed);
    findings.push({
      ...info,
      id: "ai-training",
      message: training.message,
      ...(training.blocked && {
        fix: "Your choice. This is separate from AI search.",
      }),
    });
    const user = access("AI user requests", USER, allowed);
    findings.push({
      ...info,
      id: "ai-user",
      message:
        user.message +
        ". These agents visit when a user asks; some may not follow robots.txt.",
      ...(user.blocked && {
        fix: "Your choice. Blocking these can stop AI assistants fetching the page for a user.",
      }),
    });
  }

  findings.push({
    id: "llms-txt",
    group,
    status: "info",
    weight: 0,
    message: {
      found: "llms.txt found",
      missing: "No llms.txt (optional)",
      unavailable: "llms.txt could not be read (optional)",
    }[llmsFile.state],
  });
  return findings;
}
