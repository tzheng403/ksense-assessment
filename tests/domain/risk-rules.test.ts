import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  scoreAge,
  scoreBloodPressure,
  scoreTemperature,
} from '../../src/domain/risk-rules.ts';

const bp = (systolic: number, diastolic: number) => scoreBloodPressure({ systolic, diastolic });

describe('scoreBloodPressure', () => {
  const cases: readonly [string, number, number, number][] = [
    // label, systolic, diastolic, expected
    ['normal', 119, 79, 0],
    ['elevated: lower systolic edge', 120, 79, 1],
    ['elevated: upper systolic edge', 129, 79, 1],
    ['stage 1: lower systolic edge', 130, 70, 2],
    ['stage 1: upper systolic edge', 139, 70, 2],
    ['stage 1: lower diastolic edge', 110, 80, 2],
    ['stage 1: upper diastolic edge', 110, 89, 2],
    ['stage 2: lower systolic edge', 140, 70, 3],
    ['stage 2: lower diastolic edge', 110, 90, 3],
    ['stage 2: hypertensive crisis', 200, 120, 3],
  ];

  for (const [label, systolic, diastolic, expected] of cases) {
    it(`${label} (${systolic}/${diastolic}) scores ${expected}`, () => {
      assert.equal(bp(systolic, diastolic), expected);
    });
  }

  describe('when systolic and diastolic disagree, the higher stage wins', () => {
    it('elevated systolic + stage 1 diastolic -> stage 1', () => {
      assert.equal(bp(125, 82), 2);
    });

    it('normal systolic + stage 2 diastolic -> stage 2', () => {
      assert.equal(bp(115, 95), 3);
    });

    it('stage 2 systolic + normal diastolic -> stage 2', () => {
      assert.equal(bp(150, 70), 3);
    });

    it('stage 1 systolic + stage 2 diastolic -> stage 2', () => {
      assert.equal(bp(135, 92), 3);
    });

    it('elevated systolic + diastolic 80 is not "elevated" (requires diastolic < 80)', () => {
      assert.equal(bp(125, 80), 2);
    });
  });
});

describe('scoreTemperature', () => {
  const cases: readonly [number, number][] = [
    [96.0, 0],
    [99.5, 0],
    [99.6, 1],
    [100.9, 1],
    [101.0, 2],
    [104.1, 2],
  ];

  for (const [temperature, expected] of cases) {
    it(`${temperature}°F scores ${expected}`, () => {
      assert.equal(scoreTemperature(temperature), expected);
    });
  }
});

describe('scoreAge', () => {
  const cases: readonly [number, number][] = [
    [0, 0],
    [39, 0],
    [39.9, 0],
    [40, 1],
    [65, 1],
    [65.5, 2],
    [66, 2],
    [95, 2],
  ];

  for (const [age, expected] of cases) {
    it(`age ${age} scores ${expected}`, () => {
      assert.equal(scoreAge(age), expected);
    });
  }
});
