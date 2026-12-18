import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { assessAll } from '../../src/app.ts';
import { buildAlertReport } from '../../src/domain/alerts.ts';
import { formatRunSummary } from '../../src/report/format.ts';

describe('formatRunSummary', () => {
  it('lists each patient with its scores, issues and the alert lists', () => {
    const patients = new Map([
      ['DEMO010', { blood_pressure: '150/95', temperature: 101.2, age: 70 }],
      ['DEMO2', { blood_pressure: 'N/A', temperature: 98.6, age: 30 }],
    ]);
    const assessments = assessAll(patients);

    const output = formatRunSummary({
      assessments,
      report: buildAlertReport(assessments),
      fetch: { patients, reportedTotal: 2, pagesFetched: 1, skippedRecords: 0 },
    });

    assert.match(output, /Fetched 2 patients over 1 page\(s\) \(API reported 2\)/);
    assert.ok(output.indexOf('DEMO2 ') < output.indexOf('DEMO010'), 'rows are in natural ID order');
    assert.match(output, /DEMO010\s+3\s+2\s+2\s+7/);
    assert.match(output, /blood_pressure: malformed reading/);
    assert.match(output, /High risk \(total >= 4\)\s+\[1\]: DEMO010/);
    assert.match(output, /Data quality issues\s+\[1\]: DEMO2/);
  });
});
