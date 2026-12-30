import type { ImageSize } from "./image.js";

export type Status = "pass" | "warn" | "fail" | "info";

export interface Finding {
  id: string;
  group: string;
  status: Status;
  /** Points this check is worth. Informational findings use 0. */
  weight: number;
  message: string;
  fix?: string;
}

export interface Page {
  lang: string | undefined;
  charset: string | undefined;
  titles: string[];
  /** Lowercased meta name or property, mapped to every content value found. */
  meta: Map<string, string[]>;
  canonicals: string[];
  alternates: { lang: string; href: string }[];
  refreshUrl?: string;
  icons: string[];
  appleTouchIcons: string[];
  h1s: string[];
  /** Text of each JSON-LD script. */
  jsonLd: string[];
  /** Count of readable words when the initial HTML looks like an empty app shell. */
  appShellWords?: number;
  /** Text visitors cannot see, with the element that hides it. */
  hiddenTexts: HiddenText[];
}

export interface HiddenText {
  element: string;
  line: number;
  text: string;
}

export interface Source {
  /** Final URL after redirects, or undefined for a local file. */
  url: string | undefined;
  /** What to show the user: the final URL or the file path. */
  label: string;
  html: string;
  /** X-Robots-Tag header, if the server sent one. */
  robotsHeader: string | undefined;
}

/** What happened when loading the og:image. */
export type ImageResult =
  | { state: "loaded"; size: ImageSize | undefined }
  | { state: "failed"; reason: string }
  | { state: "skipped" };

/** How a site answered requests that used AI crawlers' names. */
export type FirewallResult =
  | {
      state: "checked";
      same: string[];
      refused: string[];
      /** Answered with a page unlike the normal one, such as a challenge. */
      different: string[];
      unclear: string[];
    }
  | { state: "inconclusive"; reason: string }
  | { state: "skipped"; reason: string };

/** A text file at the site root, such as robots.txt. */
export type SiteFile =
  | { state: "found"; text: string }
  | { state: "missing" }
  | { state: "unavailable"; reason: string };

/** How the site answered a request for a page that does not exist. */
export type MissingPage =
  | { state: "answered"; status: number; redirect: string | undefined }
  | { state: "unavailable"; reason: string };
