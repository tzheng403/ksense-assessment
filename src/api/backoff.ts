import { HttpError, MalformedResponseError, NetworkError } from './errors.ts';

export interface BackoffPolicy {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  /** Upper bound on how long we will honour a server's Retry-After. */
  readonly maxRetryAfterMs: number;
}

export const DEFAULT_BACKOFF: BackoffPolicy = {
  baseDelayMs: 500,
  maxDelayMs: 8_000,
  maxRetryAfterMs: 60_000,
};

const TRANSIENT_SERVER_STATUSES = new Set([500, 502, 503, 504]);
const RATE_LIMITED = 429;

/**
 * Safe-to-repeat requests (GET) retry on anything transient. Requests with side
 * effects only retry when the server clearly rejected them before doing work
 * (429): a 5xx or dropped connection might still have been processed.
 */
export function isRetryable(error: unknown, { idempotent }: { idempotent: boolean }): boolean {
  if (error instanceof HttpError) {
    if (error.status === RATE_LIMITED) return true;
    return idempotent && TRANSIENT_SERVER_STATUSES.has(error.status);
  }
  if (error instanceof NetworkError || error instanceof MalformedResponseError) return idempotent;
  return false;
}

/** Honours Retry-After when given, otherwise exponential backoff with full jitter. */
export function computeDelayMs(
  error: unknown,
  retry: number,
  policy: BackoffPolicy,
  random: () => number = Math.random,
): number {
  if (error instanceof HttpError && error.retryAfterMs !== null) {
    return Math.min(error.retryAfterMs, policy.maxRetryAfterMs);
  }
  const ceiling = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (retry - 1));
  return Math.round(random() * ceiling);
}

/** Parses a Retry-After header (delta-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfterHeader(
  value: string | null,
  now: number = Date.now(),
): number | null {
  if (value === null || value.trim() === '') return null;

  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);

  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}
