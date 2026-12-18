import { DemoMedClient } from '../../src/api/demomed-client.ts';
import { JsonTransport } from '../../src/api/transport.ts';
import { silentLogger } from '../../src/shared/logger.ts';

export const TEST_API_KEY = 'test-key';
export const TEST_BASE_URL = 'https://api.test/api';

/** Builds a client wired to a fake fetch, with sleeps recorded instead of awaited. */
export function createTestClient(
  fetch: typeof globalThis.fetch,
  overrides: { maxRetries?: number; pageLimit?: number } = {},
) {
  const sleeps: number[] = [];
  const sleep = (ms: number) => {
    sleeps.push(ms);
    return Promise.resolve();
  };

  const transport = new JsonTransport({
    baseUrl: TEST_BASE_URL,
    apiKey: TEST_API_KEY,
    timeoutMs: 1_000,
    minRequestIntervalMs: 0,
    fetch,
    sleep,
  });

  const client = new DemoMedClient({
    transport,
    pageLimit: overrides.pageLimit ?? 2,
    maxRetries: overrides.maxRetries ?? 3,
    backoff: { baseDelayMs: 100, maxDelayMs: 1_000, maxRetryAfterMs: 30_000 },
    sleep,
    logger: silentLogger,
    random: () => 1,
  });

  return { client, sleeps };
}
