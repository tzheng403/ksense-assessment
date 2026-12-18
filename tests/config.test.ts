import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ConfigError, loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('requires an API key', () => {
    assert.throws(() => loadConfig({}), ConfigError);
    assert.throws(() => loadConfig({ KSENSE_API_KEY: '   ' }), ConfigError);
  });

  it('applies sensible defaults', () => {
    const config = loadConfig({ KSENSE_API_KEY: 'k' });

    assert.equal(config.apiKey, 'k');
    assert.equal(config.baseUrl, 'https://assessment.ksensetech.com/api');
    assert.equal(config.pageLimit, 20);
    assert.equal(config.logLevel, 'info');
  });

  it('reads overrides', () => {
    const config = loadConfig({
      KSENSE_API_KEY: 'k',
      KSENSE_BASE_URL: 'http://localhost:3000/api',
      KSENSE_PAGE_LIMIT: '5',
      KSENSE_MAX_RETRIES: '0',
      LOG_LEVEL: 'DEBUG',
    });

    assert.equal(config.baseUrl, 'http://localhost:3000/api');
    assert.equal(config.pageLimit, 5);
    assert.equal(config.maxRetries, 0);
    assert.equal(config.logLevel, 'debug');
  });

  const invalid: readonly [string, Record<string, string>][] = [
    ['a page limit above the API maximum', { KSENSE_PAGE_LIMIT: '50' }],
    ['a non-integer retry count', { KSENSE_MAX_RETRIES: 'lots' }],
    ['a non-URL base', { KSENSE_BASE_URL: 'not a url' }],
    ['a non-http protocol', { KSENSE_BASE_URL: 'ftp://example.com' }],
    ['an unknown log level', { LOG_LEVEL: 'loud' }],
  ];

  for (const [label, env] of invalid) {
    it(`rejects ${label}`, () => {
      assert.throws(() => loadConfig({ KSENSE_API_KEY: 'k', ...env }), ConfigError);
    });
  }
});
