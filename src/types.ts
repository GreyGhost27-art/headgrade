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

/** A text file at the site root, such as robots.txt. */
export type SiteFile =
  | { state: "found"; text: string }
  | { state: "missing" }
  | { state: "unavailable"; reason: string };
