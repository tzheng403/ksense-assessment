import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAge, parseBloodPressure, parseTemperature } from '../../src/domain/vitals.ts';

describe('parseBloodPressure', () => {
  it('parses a well-formed reading', () => {
    assert.deepEqual(parseBloodPressure('120/80'), {
      ok: true,
      value: { systolic: 120, diastolic: 80 },
    });
  });

  it('tolerates surrounding and inner whitespace', () => {
    assert.deepEqual(parseBloodPressure(' 135 / 88 '), {
      ok: true,
      value: { systolic: 135, diastolic: 88 },
    });
  });

  const invalid: readonly [string, unknown][] = [
    ['missing diastolic', '150/'],
    ['missing systolic', '/90'],
    ['a non-numeric marker', 'INVALID'],
    ['an API error marker', 'INVALID_BP_FORMAT'],
    ['N/A', 'N/A'],
    ['an empty string', ''],
    ['a blank string', '   '],
    ['null', null],
    ['undefined', undefined],
    ['a bare number', 120],
    ['three components', '120/80/60'],
    ['a negative component', '-120/80'],
    ['a zero component', '0/80'],
    ['units glued on', '120/80 mmHg'],
  ];

  for (const [label, input] of invalid) {
    it(`rejects ${label}`, () => {
      assert.equal(parseBloodPressure(input).ok, false);
    });
  }
});

describe('parseTemperature', () => {
  it('accepts a number', () => {
    assert.deepEqual(parseTemperature(98.6), { ok: true, value: 98.6 });
  });

  it('accepts a numeric string', () => {
    assert.deepEqual(parseTemperature(' 101.2 '), { ok: true, value: 101.2 });
  });

  const invalid: readonly [string, unknown][] = [
    ['TEMP_ERROR', 'TEMP_ERROR'],
    ['invalid', 'invalid'],
    ['an empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a boolean', true],
    ['an object', { value: 98.6 }],
    ['a number with units', '98.6F'],
  ];

  for (const [label, input] of invalid) {
    it(`rejects ${label}`, () => {
      assert.equal(parseTemperature(input).ok, false);
    });
  }
});

describe('parseAge', () => {
  it('accepts a number', () => {
    assert.deepEqual(parseAge(45), { ok: true, value: 45 });
  });

  it('accepts a numeric string', () => {
    assert.deepEqual(parseAge('67'), { ok: true, value: 67 });
  });

  it('accepts zero (newborn)', () => {
    assert.deepEqual(parseAge(0), { ok: true, value: 0 });
  });

  const invalid: readonly [string, unknown][] = [
    ['a spelled-out number', 'fifty-three'],
    ['unknown', 'unknown'],
    ['an empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['a negative number', -4],
    ['NaN', Number.NaN],
  ];

  for (const [label, input] of invalid) {
    it(`rejects ${label}`, () => {
      assert.equal(parseAge(input).ok, false);
    });
  }
});
