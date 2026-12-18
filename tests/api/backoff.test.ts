import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_BACKOFF,
  computeDelayMs,
  isRetryable,
  parseRetryAfterHeader,
} from '../../src/api/backoff.ts';
import { HttpError, MalformedResponseError, NetworkError } from '../../src/api/errors.ts';

const http = (status: number, retryAfterMs: number | null = null) =>
  new HttpError(status, '', retryAfterMs);

describe('isRetryable', () => {
  const idempotent = { idempotent: true };
  const unsafe = { idempotent: false };

  it('retries rate limits for every request', () => {
    assert.equal(isRetryable(http(429), idempotent), true);
    assert.equal(isRetryable(http(429), unsafe), true);
  });

  for (const status of [500, 502, 503, 504]) {
    it(`retries ${status} only for idempotent requests`, () => {
      assert.equal(isRetryable(http(status), idempotent), true);
      assert.equal(isRetryable(http(status), unsafe), false);
    });
  }

  for (const status of [400, 401, 403, 404, 422]) {
    it(`never retries client error ${status}`, () => {
      assert.equal(isRetryable(http(status), idempotent), false);
    });
  }

  it('retries network failures and malformed bodies only when idempotent', () => {
    for (const error of [new NetworkError('reset'), new MalformedResponseError('bad')]) {
      assert.equal(isRetryable(error, idempotent), true);
      assert.equal(isRetryable(error, unsafe), false);
    }
  });

  it('does not retry programming errors', () => {
    assert.equal(isRetryable(new TypeError('oops'), idempotent), false);
  });
});

describe('computeDelayMs', () => {
  it('uses the server-provided Retry-After', () => {
    assert.equal(computeDelayMs(http(429, 24_000), 1, DEFAULT_BACKOFF), 24_000);
  });

  it('caps an unreasonable Retry-After', () => {
    assert.equal(
      computeDelayMs(http(429, 3_600_000), 1, DEFAULT_BACKOFF),
      DEFAULT_BACKOFF.maxRetryAfterMs,
    );
  });

  it('grows exponentially and is capped at maxDelayMs', () => {
    const atMax = () => 1;
    const policy = { baseDelayMs: 100, maxDelayMs: 1_000, maxRetryAfterMs: 0 };

    assert.deepEqual(
      [1, 2, 3, 4, 5, 6].map((retry) => computeDelayMs(http(503), retry, policy, atMax)),
      [100, 200, 400, 800, 1_000, 1_000],
    );
  });

  it('applies full jitter', () => {
    const policy = { baseDelayMs: 1_000, maxDelayMs: 10_000, maxRetryAfterMs: 0 };
    assert.equal(
      computeDelayMs(http(503), 1, policy, () => 0),
      0,
    );
    assert.equal(
      computeDelayMs(http(503), 1, policy, () => 0.5),
      500,
    );
  });
});

describe('parseRetryAfterHeader', () => {
  it('reads delta-seconds', () => {
    assert.equal(parseRetryAfterHeader('3'), 3_000);
  });

  it('reads an HTTP date relative to now', () => {
    const now = Date.parse('2025-01-01T00:00:00Z');
    assert.equal(parseRetryAfterHeader('Wed, 01 Jan 2025 00:00:05 GMT', now), 5_000);
  });

  it('returns null for absent or garbage values', () => {
    assert.equal(parseRetryAfterHeader(null), null);
    assert.equal(parseRetryAfterHeader(''), null);
    assert.equal(parseRetryAfterHeader('soon'), null);
  });
});
