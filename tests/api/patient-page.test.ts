import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MalformedResponseError } from '../../src/api/errors.ts';
import { extractPatients, parsePatientPage } from '../../src/api/patient-page.ts';

const record = (id: string) => ({ patient_id: id, age: 40 });

describe('parsePatientPage', () => {
  it('reads the documented { data, pagination } envelope', () => {
    const page = parsePatientPage(
      {
        data: [record('DEMO001')],
        pagination: { page: 1, limit: 5, total: 47, totalPages: 10, hasNext: true },
        metadata: { version: 'v1.0' },
      },
      1,
      5,
    );

    assert.deepEqual(page, { records: [record('DEMO001')], total: 47, hasNext: true });
  });

  it('reads the alternate { patients, total_records, per_page } envelope', () => {
    const body = {
      patients: [record('DEMO042')],
      count: 1,
      total_records: 47,
      current_page: 3,
      per_page: 20,
    };

    assert.deepEqual(parsePatientPage(body, 3, 20), {
      records: [record('DEMO042')],
      total: 47,
      hasNext: false,
    });
    assert.equal(parsePatientPage({ ...body, current_page: 2 }, 2, 20).hasNext, true);
  });

  it('falls back to totalPages when hasNext is absent', () => {
    const page = parsePatientPage({ data: [], pagination: { totalPages: 3 } }, 2, 20);
    assert.equal(page.hasNext, true);
  });

  it('treats a full page as "maybe more" when there is no pagination metadata', () => {
    assert.equal(parsePatientPage({ data: [record('A'), record('B')] }, 1, 2).hasNext, true);
    assert.equal(parsePatientPage({ data: [record('A')] }, 1, 2).hasNext, false);
    assert.equal(parsePatientPage({ data: [] }, 1, 2).hasNext, false);
  });

  const malformed: readonly [string, unknown][] = [
    ['null', null],
    ['an array', []],
    ['an error body', { error: 'Bad gateway' }],
    ['a non-array data field', { data: 'oops' }],
  ];

  for (const [label, body] of malformed) {
    it(`rejects ${label} as malformed`, () => {
      assert.throws(() => parsePatientPage(body, 1, 5), MalformedResponseError);
    });
  }
});

describe('extractPatients', () => {
  it('keys valid records by patient_id', () => {
    const { patients, skipped } = extractPatients([record('A'), record('B')]);

    assert.deepEqual([...patients.keys()], ['A', 'B']);
    assert.deepEqual(skipped, []);
  });

  it('keeps the first copy of a duplicated patient', () => {
    const first = { patient_id: 'A', age: 1 };
    const { patients, skipped } = extractPatients([first, { patient_id: 'A', age: 2 }]);

    assert.equal(patients.get('A'), first);
    assert.equal(skipped.length, 1);
  });

  it('skips records that cannot be attributed to a patient', () => {
    const { patients, skipped } = extractPatients([
      null,
      'x',
      {},
      { patient_id: '  ' },
      { patient_id: 7 },
    ]);

    assert.equal(patients.size, 0);
    assert.equal(skipped.length, 5);
  });
});
