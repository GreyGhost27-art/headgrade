import { isAllowed, parseRobots, type Robots } from "../robots.js";
import type { Finding, MissingPage, SiteFile } from "../types.js";

// Purposes are from each company's own crawler documentation.
const SEARCH = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"];
const TRAINING = ["GPTBot", "ClaudeBot", "Google-Extended"];
const USER = ["ChatGPT-User", "Claude-User", "Perplexity-User"];
// From an IETF draft, so the name and meaning may change:
// https://datatracker.ietf.org/doc/draft-kelley-aipref-training-preference-signal/
const TRAINING_SIGNAL = "__usage_ai-training";

function access(label: string, crawlers: string[], allowed: (name: string) => boolean) {
  const yes = crawlers.filter(allowed);
  const no = crawlers.filter((name) => !yes.includes(name));
  const parts = [
    yes.length > 0 && `allowed: ${yes.join(", ")}`,
    no.length > 0 && `blocked: ${no.join(", ")}`,
  ].filter(Boolean);
  return { message: `${label} ${parts.join("; ")}`, blocked: no.length > 0 };
}

function trainingSignal(robots: Robots, url: string): { message: string; fix?: string } {
  const label = `Draft AI training signal (${TRAINING_SIGNAL})`;
  // The draft says a * group does not count, so do not let isAllowed fall back to it.
  if (!robots.has(TRAINING_SIGNAL)) return { message: `${label} is not set` };
  return isAllowed(robots, TRAINING_SIGNAL, url)
    ? { message: `${label} allows AI training on this page` }
    : {
        message: `${label} asks not to use this page for AI training`,
        fix: "Your choice. This states a preference and does not block any crawler.",
      };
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
    findings.push({ ...info, id: "ai-training-signal", ...trainingSignal(robots, url) });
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

/** https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors#soft-404-errors */
export function checkSoft404(page: MissingPage): Finding {
  const info = { id: "soft-404", group: "Crawlers", status: "info" as const, weight: 0 };
  if (page.state === "unavailable") {
    return { ...info, message: `Soft 404 check was inconclusive: ${page.reason}` };
  }
  const { status, redirect } = page;
  const answer = redirect ? `redirects to ${redirect}, which returns HTTP ${status}` : `returns HTTP ${status}`;
  if (status === 404 || status === 410) {
    return { ...info, message: `A page that does not exist ${answer}` };
  }
  // A firewall, rate limit or server error does not show how missing pages are handled.
  if (status >= 400) {
    return { ...info, message: `Soft 404 check was inconclusive: a random address ${answer}` };
  }
  return {
    ...info,
    message: `Possible soft 404: a page that does not exist ${answer}`,
    fix: "Return 404 or 410 for addresses that do not exist, not a normal page or a redirect to one.",
  };
}
