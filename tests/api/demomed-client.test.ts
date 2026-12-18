import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HttpError } from '../../src/api/errors.ts';
import { type RecordedCall, createFakeFetch, json } from '../helpers/fake-fetch.ts';
import { createTestClient } from '../helpers/client-factory.ts';

const patient = (n: number) => ({ patient_id: `DEMO${String(n).padStart(3, '0')}`, age: 40 });

/** Serves `total` patients in pages of `limit` using the documented envelope. */
function pagedApi(total: number, limit: number) {
  const totalPages = Math.ceil(total / limit);
  return (call: RecordedCall) => {
    const page = Number(call.url.searchParams.get('page'));
    const start = (page - 1) * limit;
    const data = Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, i) =>
      patient(start + i + 1),
    );
    return json(200, {
      data,
      pagination: { page, limit, total, totalPages, hasNext: page < totalPages },
    });
  };
}

const pagesRequested = (calls: readonly RecordedCall[]) =>
  calls.map((call) => call.url.searchParams.get('page'));

describe('DemoMedClient.fetchAllPatients', () => {
  it('walks every page and stops when there is no next page', async () => {
    const fake = createFakeFetch(pagedApi(5, 2));
    const { client } = createTestClient(fake.fetch);

    const result = await client.fetchAllPatients();

    assert.deepEqual(
      [...result.patients.keys()],
      ['DEMO001', 'DEMO002', 'DEMO003', 'DEMO004', 'DEMO005'],
    );
    assert.equal(result.reportedTotal, 5);
    assert.equal(result.pagesFetched, 3);
    assert.deepEqual(pagesRequested(fake.calls), ['1', '2', '3']);
    assert.equal(fake.calls[0]?.url.searchParams.get('limit'), '2');
  });

  it('retries a 429 after the server-requested delay', async () => {
    const serve = pagedApi(2, 2);
    const fake = createFakeFetch((call, attempt) =>
      attempt === 1 ? json(429, { error: 'Rate limit exceeded', retry_after: 3 }) : serve(call),
    );
    const { client, sleeps } = createTestClient(fake.fetch);

    const result = await client.fetchAllPatients();

    assert.equal(result.patients.size, 2);
    assert.deepEqual(sleeps, [3_000]);
  });

  for (const status of [500, 502, 503]) {
    it(`retries a transient ${status} with backoff`, async () => {
      const serve = pagedApi(2, 2);
      const fake = createFakeFetch((call, attempt) =>
        attempt <= 2 ? json(status, { error: 'boom' }) : serve(call),
      );
      const { client, sleeps } = createTestClient(fake.fetch);

      const result = await client.fetchAllPatients();

      assert.equal(result.patients.size, 2);
      assert.deepEqual(sleeps, [100, 200]);
    });
  }

  it('retries a 200 whose body is not a patient page', async () => {
    const serve = pagedApi(2, 2);
    const fake = createFakeFetch((call, attempt) =>
      attempt === 1 ? json(200, { unexpected: true }) : serve(call),
    );
    const { client } = createTestClient(fake.fetch);

    assert.equal((await client.fetchAllPatients()).patients.size, 2);
  });

  it('gives up once the retry budget is spent', async () => {
    const fake = createFakeFetch(() => json(503, { error: 'Service unavailable' }));
    const { client } = createTestClient(fake.fetch, { maxRetries: 2 });

    await assert.rejects(client.fetchAllPatients(), { name: 'HttpError', status: 503 });
    assert.equal(fake.calls.length, 3);
  });

  it('fails fast on an authentication error', async () => {
    const fake = createFakeFetch(() => json(401, { error: 'Invalid API key' }));
    const { client } = createTestClient(fake.fetch);

    await assert.rejects(client.fetchAllPatients(), HttpError);
    assert.equal(fake.calls.length, 1);
  });

  it('handles pages that switch between the two envelope shapes', async () => {
    const fake = createFakeFetch((call) => {
      const page = Number(call.url.searchParams.get('page'));
      if (page === 1) {
        return json(200, {
          data: [patient(1), patient(2)],
          pagination: { page: 1, limit: 2, total: 3, totalPages: 2, hasNext: true },
        });
      }
      return json(200, {
        patients: [patient(3)],
        count: 1,
        total_records: 3,
        current_page: 2,
        per_page: 2,
      });
    });
    const { client } = createTestClient(fake.fetch);

    const result = await client.fetchAllPatients();

    assert.deepEqual([...result.patients.keys()], ['DEMO001', 'DEMO002', 'DEMO003']);
    assert.equal(fake.calls.length, 2);
  });

  it('de-duplicates a patient repeated across pages', async () => {
    const fake = createFakeFetch((call) => {
      const page = Number(call.url.searchParams.get('page'));
      const data = page === 1 ? [patient(1), patient(2)] : [patient(2), patient(3)];
      return json(200, { data, pagination: { page, totalPages: 2, total: 3 } });
    });
    const { client } = createTestClient(fake.fetch);

    const result = await client.fetchAllPatients();

    assert.equal(result.patients.size, 3);
    assert.equal(result.skippedRecords, 1);
  });

  it('stops on an empty page even if the server claims there is more', async () => {
    const fake = createFakeFetch(() => json(200, { data: [], pagination: { hasNext: true } }));
    const { client } = createTestClient(fake.fetch);

    const result = await client.fetchAllPatients();

    assert.equal(result.patients.size, 0);
    assert.equal(fake.calls.length, 1);
  });
});

describe('DemoMedClient.submitAssessment', () => {
  const report = {
    high_risk_patients: ['DEMO002'],
    fever_patients: [],
    data_quality_issues: ['DEMO004'],
  };

  it('posts the alert lists as JSON', async () => {
    const fake = createFakeFetch(() => json(200, { success: true }));
    const { client } = createTestClient(fake.fetch);

    assert.deepEqual(await client.submitAssessment(report), { success: true });
    assert.equal(fake.calls[0]?.method, 'POST');
    assert.equal(fake.calls[0].url.pathname, '/api/submit-assessment');
    assert.deepEqual(fake.calls[0].body, report);
  });

  it('retries a rate-limited submission', async () => {
    const fake = createFakeFetch((_call, attempt) =>
      attempt === 1 ? json(429, { retry_after: 1 }) : json(200, { success: true }),
    );
    const { client } = createTestClient(fake.fetch);

    await client.submitAssessment(report);
    assert.equal(fake.calls.length, 2);
  });

  it('does not retry a 5xx, since the attempt may already have been counted', async () => {
    const fake = createFakeFetch(() => json(503, { error: 'Service unavailable' }));
    const { client } = createTestClient(fake.fetch);

    await assert.rejects(client.submitAssessment(report), { status: 503 });
    assert.equal(fake.calls.length, 1);
  });
});
