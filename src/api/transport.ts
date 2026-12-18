import { parseRetryAfterHeader } from './backoff.ts';
import { HttpError, MalformedResponseError, NetworkError } from './errors.ts';

export interface TransportOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly timeoutMs: number;
  /** Minimum spacing between request starts, to stay under the rate limit proactively. */
  readonly minRequestIntervalMs: number;
  readonly fetch?: typeof fetch;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

export interface RequestOptions {
  readonly query?: Readonly<Record<string, string | number>>;
  readonly body?: unknown;
}

/**
 * A single JSON request/response round trip with authentication, a timeout and
 * client-side pacing. It does not retry: failures surface as typed errors and
 * the caller decides what is safe to repeat.
 */
export class JsonTransport {
  readonly #options: TransportOptions;
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  #nextSlotAt = 0;

  constructor(options: TransportOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? Date.now;
  }

  async request(
    method: 'GET' | 'POST',
    path: string,
    options: RequestOptions = {},
  ): Promise<unknown> {
    await this.#waitForSlot();

    const url = this.#buildUrl(path, options.query);
    const headers: Record<string, string> = {
      accept: 'application/json',
      'x-api-key': this.#options.apiKey,
    };
    if (options.body !== undefined) headers['content-type'] = 'application/json';

    let response: Response;
    let text: string;
    try {
      response = await this.#fetch(url, {
        method,
        headers,
        body: options.body === undefined ? null : JSON.stringify(options.body),
        signal: AbortSignal.timeout(this.#options.timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      throw new NetworkError(`${method} ${url.pathname} failed: ${describe(error)}`, {
        cause: error,
      });
    }

    const json = tryParseJson(text);

    if (!response.ok) {
      throw new HttpError(response.status, text, retryAfterMs(response, json, this.#now()));
    }
    if (json === undefined) {
      throw new MalformedResponseError(`${method} ${url.pathname} returned non-JSON body`);
    }
    return json;
  }

  #buildUrl(path: string, query: RequestOptions['query'] = {}): URL {
    const base = this.#options.baseUrl.endsWith('/')
      ? this.#options.baseUrl
      : `${this.#options.baseUrl}/`;
    const url = new URL(path.replace(/^\//, ''), base);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    return url;
  }

  async #waitForSlot(): Promise<void> {
    const now = this.#now();
    const waitMs = this.#nextSlotAt - now;
    this.#nextSlotAt = Math.max(now, this.#nextSlotAt) + this.#options.minRequestIntervalMs;
    if (waitMs > 0) await this.#options.sleep(waitMs);
  }
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Prefer the standard header; fall back to the `retry_after` (seconds) field this API sends. */
function retryAfterMs(response: Response, json: unknown, now: number): number | null {
  const fromHeader = parseRetryAfterHeader(response.headers.get('retry-after'), now);
  if (fromHeader !== null) return fromHeader;

  if (typeof json === 'object' && json !== null && 'retry_after' in json) {
    const seconds = Number(json.retry_after);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  }
  return null;
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.name === 'TimeoutError' ? 'timed out' : error.message;
  return String(error);
}
