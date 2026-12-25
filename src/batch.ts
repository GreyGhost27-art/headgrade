import { once } from "node:events";
import type { Readable, Writable } from "node:stream";
import { Worker } from "node:worker_threads";
import type { Outcome } from "./batch-worker.js";

export interface BatchLimits {
  /** Most pages in one run. */
  pages: number;
  /** Largest input line, in bytes. */
  lineBytes: number;
  /** Longest time on one page. */
  pageMs: number;
  /** Most memory for the checks. */
  memoryMb: number;
}

export const LIMITS: BatchLimits = {
  pages: 1000,
  lineBytes: 10_000_000,
  pageMs: 5000,
  memoryMb: 256,
};

const TOO_LONG = Symbol("too long");

/** Split into lines without ever holding more than one line of `max` bytes. */
async function* readLines(
  input: Readable,
  max: number,
): AsyncGenerator<string | typeof TOO_LONG> {
  let parts: Buffer[] = [];
  let size = 0;
  const take = () => {
    const line = size > max ? TOO_LONG : Buffer.concat(parts).toString();
    parts = [];
    size = 0;
    return line;
  };
  const add = (part: Buffer) => {
    size += part.length;
    if (size > max) parts = [];
    else parts.push(part);
  };
  for await (const chunk of input) {
    let rest = chunk as Buffer;
    for (let end = rest.indexOf(10); end >= 0; end = rest.indexOf(10)) {
      add(rest.subarray(0, end));
      yield take();
      rest = rest.subarray(end + 1);
    }
    add(rest);
  }
  if (size > 0) yield take();
}

/** JSON on one line, even for readers that also split on Unicode line breaks. */
const toLine = (value: object) =>
  JSON.stringify(value).replace(
    /[\u0085\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/**
 * Checks pages in a separate thread. A page that takes too long or too much
 * memory stops that thread, and the next page gets a new one.
 */
class Checker {
  private worker: Worker | undefined;
  private settle: (outcome: Outcome) => void = () => {};

  constructor(private readonly limits: BatchLimits) {}

  private start(): Worker {
    const worker = new Worker(new URL("./batch-worker.js", import.meta.url), {
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: this.limits.memoryMb },
    });
    worker.on("message", (outcome: Outcome) => this.settle(outcome));
    worker.on("error", (error: NodeJS.ErrnoException) => {
      // The thread has ended, so the next page needs a new one.
      if (this.worker !== worker) return;
      this.worker = undefined;
      this.settle({
        error:
          error.code === "ERR_WORKER_OUT_OF_MEMORY"
            ? "needed too much memory"
            : "the page could not be checked",
      });
    });
    return worker;
  }

  async check(line: string): Promise<Outcome> {
    const worker = (this.worker ??= this.start());
    let timer: NodeJS.Timeout | undefined;
    const outcome = await new Promise<Outcome | undefined>((resolve) => {
      this.settle = resolve;
      timer = setTimeout(() => resolve(undefined), this.limits.pageMs);
      worker.postMessage(line);
    });
    clearTimeout(timer);
    if (outcome) return outcome;
    await this.stop();
    return { error: `took longer than ${this.limits.pageMs / 1000}s` };
  }

  async stop(): Promise<void> {
    const worker = this.worker;
    this.worker = undefined;
    await worker?.terminate();
  }
}

/**
 * Check one page per input line and write one result per line, in order.
 * Returns false if there were more pages than the limit.
 */
export async function runBatch(
  input: Readable,
  output: Writable,
  limits: BatchLimits = LIMITS,
): Promise<boolean> {
  const checker = new Checker(limits);
  let line = 0;
  let pages = 0;
  try {
    for await (const text of readLines(input, limits.lineBytes)) {
      line++;
      if (text !== TOO_LONG && text.trim() === "") continue;
      if (++pages > limits.pages) return false;
      const outcome: Outcome =
        text === TOO_LONG
          ? { error: `line is larger than ${limits.lineBytes} bytes` }
          : await checker.check(text);
      if (!output.write(`${toLine({ line, ...outcome })}\n`)) {
        await once(output, "drain");
      }
    }
    return true;
  } finally {
    await checker.stop();
  }
}
