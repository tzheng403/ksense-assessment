import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildAlertReport } from '../../src/domain/alerts.ts';
import { assessPatient } from '../../src/domain/assessment.ts';

describe('buildAlertReport', () => {
  it('flags high risk at a total of exactly 4 but not 3', () => {
    const report = buildAlertReport([
      // 3 (stage 2) + 0 + 1 = 4
      assessPatient('AT_FOUR', { blood_pressure: '140/80', temperature: 98.6, age: 40 }),
      // 2 (stage 1) + 0 + 1 = 3
      assessPatient('AT_THREE', { blood_pressure: '130/70', temperature: 98.6, age: 40 }),
    ]);

    assert.deepEqual(report.high_risk_patients, ['AT_FOUR']);
  });

  it('flags fever at 99.6°F but not 99.5°F, and never for an unusable reading', () => {
    const report = buildAlertReport([
      assessPatient('FEVER', { blood_pressure: '110/70', temperature: 99.6, age: 30 }),
      assessPatient('NORMAL', { blood_pressure: '110/70', temperature: 99.5, age: 30 }),
      assessPatient('BROKEN', { blood_pressure: '110/70', temperature: 'TEMP_ERROR', age: 30 }),
    ]);

    assert.deepEqual(report.fever_patients, ['FEVER']);
  });

  it('lists every patient with at least one data quality issue', () => {
    const report = buildAlertReport([
      assessPatient('CLEAN', { blood_pressure: '110/70', temperature: 98.6, age: 30 }),
      assessPatient('BAD_AGE', { blood_pressure: '110/70', temperature: 98.6, age: null }),
      assessPatient('BAD_BP', { blood_pressure: '150/', temperature: 98.6, age: 30 }),
    ]);

    assert.deepEqual(report.data_quality_issues, ['BAD_AGE', 'BAD_BP']);
  });

  it('lets one patient appear in several lists', () => {
    const report = buildAlertReport([
      assessPatient('ALL', { blood_pressure: 'N/A', temperature: 103, age: 80 }),
    ]);

    assert.deepEqual(report, {
      high_risk_patients: ['ALL'],
      fever_patients: ['ALL'],
      data_quality_issues: ['ALL'],
    });
  });

  it('sorts IDs naturally so DEMO2 comes before DEMO10', () => {
    const fever = { blood_pressure: '110/70', temperature: 101, age: 30 };
    const report = buildAlertReport([
      assessPatient('DEMO10', fever),
      assessPatient('DEMO2', fever),
    ]);

    assert.deepEqual(report.fever_patients, ['DEMO2', 'DEMO10']);
  });
});
