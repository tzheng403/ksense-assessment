/** The server answered with a non-2xx status. */
export class HttpError extends Error {
  override readonly name = 'HttpError';
  readonly status: number;
  readonly body: string;
  /** Server-requested wait (Retry-After header or `retry_after` body field), if any. */
  readonly retryAfterMs: number | null;

  constructor(status: number, body: string, retryAfterMs: number | null) {
    super(`HTTP ${status}: ${body.slice(0, 200)}`);
    this.status = status;
    this.body = body;
    this.retryAfterMs = retryAfterMs;
  }
}

/** The request never produced a response: DNS, connection reset, timeout... */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
}

/** A 2xx response whose body is not something we can use. */
export class MalformedResponseError extends Error {
  override readonly name = 'MalformedResponseError';
}
