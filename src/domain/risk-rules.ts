import type { BloodPressure } from './types.ts';

/**
 * Risk scoring rules, kept as pure functions over already-validated readings.
 * Every clinical threshold lives here so a rule change is a one-line diff.
 */

export const BLOOD_PRESSURE_POINTS = {
  normal: 0,
  elevated: 1,
  stage1: 2,
  stage2: 3,
} as const;

export const TEMPERATURE_F = {
  /** Lowest reading counted as a fever (inclusive). Also drives the fever alert list. */
  lowFever: 99.6,
  /** Lowest reading counted as a high fever (inclusive). */
  highFever: 101.0,
} as const;

export const AGE_YEARS = {
  /** First age in the 40-65 band (inclusive). */
  middleBandStart: 40,
  /** Last age in the 40-65 band (inclusive); anything above is "over 65". */
  middleBandEnd: 65,
} as const;

export const HIGH_RISK_MIN_TOTAL = 4;

function systolicPoints(systolic: number): number {
  if (systolic >= 140) return BLOOD_PRESSURE_POINTS.stage2;
  if (systolic >= 130) return BLOOD_PRESSURE_POINTS.stage1;
  if (systolic >= 120) return BLOOD_PRESSURE_POINTS.elevated;
  return BLOOD_PRESSURE_POINTS.normal;
}

/** Diastolic has no "elevated" band: anything under 80 is normal. */
function diastolicPoints(diastolic: number): number {
  if (diastolic >= 90) return BLOOD_PRESSURE_POINTS.stage2;
  if (diastolic >= 80) return BLOOD_PRESSURE_POINTS.stage1;
  return BLOOD_PRESSURE_POINTS.normal;
}

/** Each component is staged on its own and the higher stage wins. */
export function scoreBloodPressure({ systolic, diastolic }: BloodPressure): number {
  return Math.max(systolicPoints(systolic), diastolicPoints(diastolic));
}

export function scoreTemperature(temperatureF: number): number {
  if (temperatureF >= TEMPERATURE_F.highFever) return 2;
  if (temperatureF >= TEMPERATURE_F.lowFever) return 1;
  return 0;
}

export function isFever(temperatureF: number): boolean {
  return temperatureF >= TEMPERATURE_F.lowFever;
}

export function scoreAge(age: number): number {
  if (age > AGE_YEARS.middleBandEnd) return 2;
  if (age >= AGE_YEARS.middleBandStart) return 1;
  return 0;
}
