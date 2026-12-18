export interface RetryOptions {
  /** Retries after the first attempt; 0 disables retrying. */
  readonly maxRetries: number;
  readonly shouldRetry: (error: unknown) => boolean;
  /** Delay before retry number `retry` (1-based). */
  readonly delayMs: (error: unknown, retry: number) => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly onRetry?: (details: { error: unknown; retry: number; delayMs: number }) => void;
}

/**
 * Runs `operation` until it succeeds, a non-retryable error is thrown, or the
 * retry budget is spent. The last error is rethrown untouched.
 */
export async function retry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      // The n-th failed attempt is followed by retry number n.
      if (attempt > options.maxRetries || !options.shouldRetry(error)) throw error;

      const delayMs = options.delayMs(error, attempt);
      options.onRetry?.({ error, retry: attempt, delayMs });
      await options.sleep(delayMs);
    }
  }
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
