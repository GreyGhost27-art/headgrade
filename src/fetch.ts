import { readFile } from "node:fs/promises";
import type { Source } from "./types.js";

export class LoadError extends Error {}

export interface LoadOptions {
  timeoutMs?: number;
  maxBytes?: number;
}

const USER_AGENT =
  "headgrade (+https://github.com/GreyGhost27-art/headgrade)";

export async function loadUrl(
  url: string,
  { timeoutMs = 15_000, maxBytes = 5_000_000 }: LoadOptions = {},
): Promise<Source> {
  try {
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.8" },
      // Covers the body as well as the headers.
      signal: AbortSignal.timeout(timeoutMs),
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok) {
      await response.body?.cancel();
      throw new LoadError(`${url} returned HTTP ${response.status}`);
    }
    if (type && !/text\/html|application\/xhtml\+xml/i.test(type)) {
      await response.body?.cancel();
      throw new LoadError(`${url} is not an HTML page (${type})`);
    }
    const bytes = await readLimited(response, maxBytes, url);
    return {
      url: response.url,
      label: response.url,
      html: decode(bytes, type),
      robotsHeader: response.headers.get("x-robots-tag") ?? undefined,
    };
  } catch (error) {
    if (error instanceof LoadError) throw error;
    const { name, message, cause } = error as Error;
    if (name === "TimeoutError") {
      throw new LoadError(`${url} timed out after ${timeoutMs / 1000}s`);
    }
    const reason = cause instanceof Error ? cause.message : message;
    throw new LoadError(`Could not load ${url}: ${reason || message}`);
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
