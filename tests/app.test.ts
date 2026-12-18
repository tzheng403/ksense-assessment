import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

import { runAssessment } from '../src/app.ts';
import { createFakeFetch, json } from './helpers/fake-fetch.ts';
import { createTestClient } from './helpers/client-factory.ts';

/**
 * Golden test: the 47 records the live API served (captured once, all
 * synthetic), run end to end through pagination, a flaky network and
 * scoring. The expected lists were worked out by hand from the rules,
 * independently of the code.
 */
const fixture = JSON.parse(
  await readFile(new URL('fixtures/demomed-patients.json', import.meta.url), 'utf8'),
) as unknown[];

const EXPECTED = {
  high_risk_patients: [
    'DEMO002',
    'DEMO006',
    'DEMO007',
    'DEMO008',
    'DEMO010',
    'DEMO012',
    'DEMO016',
    'DEMO019',
    'DEMO020',
    'DEMO021',
    'DEMO022',
    'DEMO027',
    'DEMO028',
    'DEMO031',
    'DEMO032',
    'DEMO033',
    'DEMO040',
    'DEMO041',
    'DEMO045',
    'DEMO048',
  ],
  fever_patients: [
    'DEMO005',
    'DEMO008',
    'DEMO009',
    'DEMO012',
    'DEMO021',
    'DEMO023',
    'DEMO037',
    'DEMO038',
    'DEMO047',
  ],
  data_quality_issues: [
    'DEMO004',
    'DEMO005',
    'DEMO007',
    'DEMO023',
    'DEMO024',
    'DEMO035',
    'DEMO036',
    'DEMO043',
  ],
};

describe('runAssessment (end to end against a simulated DemoMed API)', () => {
  it('produces the expected alert lists despite rate limits, outages and mixed envelopes', async () => {
    const limit = 5;
    const total = fixture.length;
    const totalPages = Math.ceil(total / limit);

    const fake = createFakeFetch((call, attempt) => {
      const page = Number(call.url.searchParams.get('page'));
      if (page === 2 && attempt === 1)
        return json(429, { error: 'Rate limit exceeded', retry_after: 2 });
      if (page === 4 && attempt < 3) return json(503, { error: 'Service unavailable' });

      const records = fixture.slice((page - 1) * limit, page * limit);
      return page % 3 === 0
        ? json(200, {
            patients: records,
            count: records.length,
            total_records: total,
            current_page: page,
            per_page: limit,
          })
        : json(200, {
            data: records,
            pagination: { page, limit, total, totalPages, hasNext: page < totalPages },
          });
    });
    const { client } = createTestClient(fake.fetch, { pageLimit: limit });

    const run = await runAssessment(client);

    assert.equal(run.assessments.length, 47);
    assert.equal(run.fetch.reportedTotal, 47);
    assert.deepEqual(run.report, EXPECTED);
  });
});
