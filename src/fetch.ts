import { readFile } from "node:fs/promises";
import { imageSize } from "./image.js";
import type { ImageResult, SiteFile, Source } from "./types.js";

export class LoadError extends Error {
  /** HTTP status, when the server answered with an error. */
  status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export interface LoadOptions {
  timeoutMs?: number;
  maxBytes?: number;
}

const USER_AGENT =
  "headgrade (+https://github.com/GreyGhost27-art/headgrade)";

interface Download {
  url: string;
  type: string;
  headers: Headers;
  bytes: Buffer;
}

async function download(
  url: string,
  accept: string,
  { timeoutMs = 15_000, maxBytes = 5_000_000 }: LoadOptions,
  expected?: { type: RegExp; name: string },
): Promise<Download> {
  try {
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept },
      // Covers the body as well as the headers.
      signal: AbortSignal.timeout(timeoutMs),
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok) {
      await response.body?.cancel();
      throw new LoadError(`${url} returned HTTP ${response.status}`, response.status);
    }
    if (expected && type && !expected.type.test(type)) {
      await response.body?.cancel();
      throw new LoadError(`${url} is not ${expected.name} (${type})`);
    }
    const bytes = await readLimited(response, maxBytes, url);
    return { url: response.url, type, headers: response.headers, bytes };
  } catch (error) {
    if (error instanceof LoadError) throw error;
    const { name, message, cause } = error as Error;
    if (name === "TimeoutError") {
      throw new LoadError(`${url} timed out after ${timeoutMs / 1000}s`);
    }
    // fetch follows redirects, so the host that failed may not be the one requested.
    const { code, hostname } = (cause ?? {}) as { code?: string; hostname?: string };
    if (code === "ENOTFOUND") {
      throw new LoadError(`No site found at ${hostname ?? new URL(url).hostname}. Check the spelling.`);
    }
    if (code === "ECONNREFUSED") {
      throw new LoadError(
        `Could not connect to ${new URL(url).host}, or to a site it redirects to. Check that the server is running.`,
      );
    }
    const reason = cause instanceof Error ? cause.message : message;
    throw new LoadError(`Could not load ${url}: ${reason || message}`);
  }
}

export async function loadUrl(
  address: string,
  options: LoadOptions = {},
): Promise<Source> {
  const { url, type, headers, bytes } = await download(
    address,
    "text/html,*/*;q=0.8",
    options,
    { type: /text\/html|application\/xhtml\+xml/i, name: "an HTML page" },
  );
  return {
    url,
    label: url,
    html: decode(bytes, type),
    robotsHeader: headers.get("x-robots-tag") ?? undefined,
  };
}

/** Load the preview image. A problem is a finding, not an error. */
export async function loadImage(
  url: string,
  options: LoadOptions = {},
): Promise<ImageResult> {
  try {
    const { bytes } = await download(url, "image/*", {
      maxBytes: 10_000_000,
      ...options,
    });
    return { state: "loaded", size: imageSize(bytes) };
  } catch (error) {
    if (!(error instanceof LoadError)) throw error;
    return { state: "failed", reason: error.message };
  }
}

/** Load robots.txt or llms.txt from the root of the page's site. */
export async function loadSiteFile(
  name: string,
  pageUrl: string,
  options: LoadOptions = {},
): Promise<SiteFile> {
  try {
    const url = new URL(`/${name}`, pageUrl).href;
    const { bytes, type } = await download(url, "text/plain,*/*;q=0.8", options);
    // Many sites answer every unknown address with their home page.
    if (/text\/html/i.test(type)) return { state: "missing" };
    return { state: "found", text: new TextDecoder().decode(bytes) };
  } catch (error) {
    if (!(error instanceof LoadError)) throw error;
    const { status, message } = error;
    // A 4xx means there is no file. 429 is a rate limit, not an answer.
    return status && status >= 400 && status < 500 && status !== 429
      ? { state: "missing" }
      : { state: "unavailable", reason: message };
  }
}

async function readLimited(
  response: Response,
  maxBytes: number,
  url: string,
): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > maxBytes) {
        throw new LoadError(`${url} is larger than ${maxBytes} bytes`);
      }
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

function decode(bytes: Buffer, contentType: string): string {
  const pattern = /charset\s*=\s*["']?([\w-]+)/i;
  const charset =
    pattern.exec(contentType)?.[1] ??
    pattern.exec(bytes.subarray(0, 1024).toString("latin1"))?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export async function loadFile(path: string): Promise<Source> {
  try {
    const html = await readFile(path, "utf8");
    return { url: undefined, label: path, html, robotsHeader: undefined };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    throw new LoadError(
      code === "ENOENT"
        ? `No such file: ${path} (for a website, include https://)`
        : `Could not read ${path}: ${message}`,
    );
  }
}

export function load(target: string, options?: LoadOptions): Promise<Source> {
  return /^https?:\/\//i.test(target)
    ? loadUrl(target, options)
    : loadFile(target);
}
