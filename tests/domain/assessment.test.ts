import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { assessPatient } from '../../src/domain/assessment.ts';

const healthy = { blood_pressure: '110/70', temperature: 98.6, age: 30 };

describe('assessPatient', () => {
  it('sums the three category scores', () => {
    const result = assessPatient('P1', { blood_pressure: '140/90', temperature: 101.5, age: 70 });

    assert.deepEqual(result.scores, { bloodPressure: 3, temperature: 2, age: 2 });
    assert.equal(result.totalScore, 7);
    assert.equal(result.temperatureF, 101.5);
    assert.deepEqual(result.issues, []);
  });

  it('scores a fully healthy patient at zero with no issues', () => {
    const result = assessPatient('P2', healthy);

    assert.equal(result.totalScore, 0);
    assert.deepEqual(result.issues, []);
  });

  const invalidCases: readonly [string, Record<string, unknown>, string][] = [
    ['BP missing diastolic', { ...healthy, blood_pressure: '150/' }, 'blood_pressure'],
    ['BP missing systolic', { ...healthy, blood_pressure: '/90' }, 'blood_pressure'],
    ['BP is INVALID', { ...healthy, blood_pressure: 'INVALID' }, 'blood_pressure'],
    ['BP is N/A', { ...healthy, blood_pressure: 'N/A' }, 'blood_pressure'],
    ['BP is null', { ...healthy, blood_pressure: null }, 'blood_pressure'],
    ['BP is empty', { ...healthy, blood_pressure: '' }, 'blood_pressure'],
    ['temperature is TEMP_ERROR', { ...healthy, temperature: 'TEMP_ERROR' }, 'temperature'],
    ['temperature is invalid', { ...healthy, temperature: 'invalid' }, 'temperature'],
    ['temperature is null', { ...healthy, temperature: null }, 'temperature'],
    ['temperature is empty', { ...healthy, temperature: '' }, 'temperature'],
    ['age is fifty-three', { ...healthy, age: 'fifty-three' }, 'age'],
    ['age is unknown', { ...healthy, age: 'unknown' }, 'age'],
    ['age is null', { ...healthy, age: null }, 'age'],
    ['age is empty', { ...healthy, age: '' }, 'age'],
  ];

  for (const [label, raw, field] of invalidCases) {
    it(`${label}: scores 0 for that field and reports a data quality issue`, () => {
      const result = assessPatient('P3', raw);

      assert.equal(result.totalScore, 0);
      assert.equal(result.issues.length, 1);
      assert.equal(result.issues[0]?.field, field);
    });
  }

  it('reports a field whose key is absent entirely', () => {
    const result = assessPatient('P4', { temperature: 102, age: 70 });

    assert.deepEqual(
      result.issues.map((issue) => issue.field),
      ['blood_pressure'],
    );
    assert.equal(result.totalScore, 4, 'valid fields still contribute their points');
  });

  it('records every invalid field, not just the first', () => {
    const result = assessPatient('P5', { blood_pressure: 'N/A', temperature: null, age: 'old' });

    assert.deepEqual(
      result.issues.map((issue) => issue.field),
      ['blood_pressure', 'temperature', 'age'],
    );
    assert.equal(result.totalScore, 0);
    assert.equal(result.temperatureF, null);
  });
});
