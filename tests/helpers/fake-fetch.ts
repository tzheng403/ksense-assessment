export interface RecordedCall {
  readonly method: string;
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export type FakeReply =
  | { readonly status: number; readonly json: unknown; readonly headers?: Record<string, string> }
  | { readonly status: number; readonly text: string }
  | { readonly networkError: string };

export const json = (status: number, body: unknown, headers?: Record<string, string>): FakeReply =>
  headers ? { status, json: body, headers } : { status, json: body };

/**
 * A stand-in for global fetch. Each request is answered by `handler`, which
 * sees the call and how many times that exact URL has been requested before.
 */
export function createFakeFetch(handler: (call: RecordedCall, attempt: number) => FakeReply) {
  const calls: RecordedCall[] = [];
  const attemptsByUrl = new Map<string, number>();

  const fakeFetch: typeof fetch = (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const call: RecordedCall = {
      method: init.method ?? 'GET',
      url,
      headers: { ...(init.headers as Record<string, string>) },
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    calls.push(call);

    const key = `${call.method} ${url.href}`;
    const attempt = (attemptsByUrl.get(key) ?? 0) + 1;
    attemptsByUrl.set(key, attempt);

    const reply = handler(call, attempt);
    if ('networkError' in reply) return Promise.reject(new TypeError(reply.networkError));
    if ('text' in reply) return Promise.resolve(new Response(reply.text, { status: reply.status }));
    return Promise.resolve(
      new Response(JSON.stringify(reply.json), {
        status: reply.status,
        headers: { 'content-type': 'application/json', ...reply.headers },
      }),
    );
  };

  return { fetch: fakeFetch, calls };
}
