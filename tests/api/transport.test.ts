import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HttpError, MalformedResponseError, NetworkError } from '../../src/api/errors.ts';
import { JsonTransport } from '../../src/api/transport.ts';
import { createFakeFetch, json } from '../helpers/fake-fetch.ts';

function transportWith(
  fetch: typeof globalThis.fetch,
  extra: { minRequestIntervalMs?: number; now?: () => number } = {},
) {
  const sleeps: number[] = [];
  const transport = new JsonTransport({
    baseUrl: 'https://api.test/api',
    apiKey: 'secret',
    timeoutMs: 1_000,
    minRequestIntervalMs: extra.minRequestIntervalMs ?? 0,
    fetch,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    ...(extra.now ? { now: extra.now } : {}),
  });
  return { transport, sleeps };
}

describe('JsonTransport', () => {
  it('sends the API key and query string to the right URL', async () => {
    const fake = createFakeFetch(() => json(200, { ok: true }));
    const { transport } = transportWith(fake.fetch);

    assert.deepEqual(
      await transport.request('GET', 'patients', { query: { page: 2, limit: 20 } }),
      { ok: true },
    );

    const [call] = fake.calls;
    assert.equal(call?.url.href, 'https://api.test/api/patients?page=2&limit=20');
    assert.equal(call.headers['x-api-key'], 'secret');
  });

  it('serialises a JSON body for POST', async () => {
    const fake = createFakeFetch(() => json(200, {}));
    const { transport } = transportWith(fake.fetch);

    await transport.request('POST', 'submit-assessment', { body: { a: [1] } });

    const [call] = fake.calls;
    assert.deepEqual(call?.body, { a: [1] });
    assert.equal(call.headers['content-type'], 'application/json');
  });

  it('reads retry_after from a 429 body', async () => {
    const fake = createFakeFetch(() =>
      json(429, { error: 'Rate limit exceeded', retry_after: 24 }),
    );
    const { transport } = transportWith(fake.fetch);

    await assert.rejects(transport.request('GET', 'patients'), (error: unknown) => {
      assert.ok(error instanceof HttpError);
      assert.equal(error.status, 429);
      assert.equal(error.retryAfterMs, 24_000);
      return true;
    });
  });

  it('prefers the Retry-After header over the body', async () => {
    const fake = createFakeFetch(() => json(429, { retry_after: 24 }, { 'retry-after': '2' }));
    const { transport } = transportWith(fake.fetch);

    await assert.rejects(transport.request('GET', 'patients'), { retryAfterMs: 2_000 });
  });

  it('wraps connection failures in NetworkError', async () => {
    const fake = createFakeFetch(() => ({ networkError: 'ECONNRESET' }));
    const { transport } = transportWith(fake.fetch);

    await assert.rejects(transport.request('GET', 'patients'), NetworkError);
  });

  it('rejects a 200 with a non-JSON body as malformed', async () => {
    const fake = createFakeFetch(() => ({ status: 200, text: '<html>oops</html>' }));
    const { transport } = transportWith(fake.fetch);

    await assert.rejects(transport.request('GET', 'patients'), MalformedResponseError);
  });

  it('spaces out consecutive requests by the minimum interval', async () => {
    const fake = createFakeFetch(() => json(200, {}));
    const { transport, sleeps } = transportWith(fake.fetch, {
      minRequestIntervalMs: 500,
      now: () => 1_000,
    });

    await transport.request('GET', 'a');
    await transport.request('GET', 'b');
    await transport.request('GET', 'c');

    assert.deepEqual(sleeps, [500, 1_000]);
  });
});
