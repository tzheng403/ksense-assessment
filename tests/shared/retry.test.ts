import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { retry } from '../../src/shared/retry.ts';

class Transient extends Error {}

function harness(maxRetries = 3) {
  const sleeps: number[] = [];
  return {
    sleeps,
    options: {
      maxRetries,
      shouldRetry: (error: unknown) => error instanceof Transient,
      delayMs: (_error: unknown, retryNumber: number) => retryNumber * 10,
      sleep: (ms: number) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    },
  };
}

describe('retry', () => {
  it('returns the first successful result without sleeping', async () => {
    const { options, sleeps } = harness();
    assert.equal(await retry(() => Promise.resolve('ok'), options), 'ok');
    assert.deepEqual(sleeps, []);
  });

  it('retries transient failures until one succeeds', async () => {
    const { options, sleeps } = harness();
    const result = await retry((attempt) => {
      if (attempt < 3) throw new Transient();
      return Promise.resolve(attempt);
    }, options);

    assert.equal(result, 3);
    assert.deepEqual(sleeps, [10, 20]);
  });

  it('gives up after maxRetries and rethrows the last error', async () => {
    const { options } = harness(2);
    let calls = 0;

    await assert.rejects(
      retry(() => {
        calls++;
        throw new Transient(`call ${calls}`);
      }, options),
      { message: 'call 3' },
    );
    assert.equal(calls, 3);
  });

  it('does not retry errors the predicate rejects', async () => {
    const { options } = harness();
    let calls = 0;

    await assert.rejects(
      retry(() => {
        calls++;
        throw new Error('fatal');
      }, options),
      { message: 'fatal' },
    );
    assert.equal(calls, 1);
  });
});
