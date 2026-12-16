import type { RetryOptions } from "./types";

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done);
  });
}

/** Runs `task` until it succeeds, the retry policy gives up, or `signal` aborts. */
export async function withRetry<T>(
  task: () => Promise<T> | T,
  { retry = 0, retryDelay = (n) => Math.min(1000 * 2 ** (n - 1), 30_000) }: RetryOptions,
  signal?: AbortSignal,
): Promise<T> {
  for (let failures = 1; ; failures++) {
    try {
      return await task();
    } catch (error) {
      const again = typeof retry === "function" ? retry(failures, error) : failures <= retry;
      if (!again || signal?.aborted) throw error;
      await wait(typeof retryDelay === "function" ? retryDelay(failures) : retryDelay, signal);
      if (signal?.aborted) throw error;
    }
  }
}
