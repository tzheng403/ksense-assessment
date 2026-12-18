import type { BloodPressure, ParseResult } from './types.ts';

/**
 * Parsers turn untrusted API values into typed readings. They never throw:
 * a bad value becomes a failed ParseResult with a human-readable reason, which
 * the assessment layer reports as a data quality issue.
 */

const DECIMAL = String.raw`\d+(?:\.\d+)?`;
const NUMERIC_STRING = new RegExp(`^[+-]?${DECIMAL}$`);
const BLOOD_PRESSURE = new RegExp(`^(${DECIMAL})\\s*/\\s*(${DECIMAL})$`);

const ok = <T>(value: T): ParseResult<T> => ({ ok: true, value });
const fail = <T>(reason: string): ParseResult<T> => ({ ok: false, reason });

function describeMissing(value: unknown): string | null {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (typeof value === 'string' && value.trim() === '') return 'empty';
  return null;
}

/** Accepts finite numbers and strictly numeric strings ("98.6"); rejects everything else. */
function parseNumeric(value: unknown): ParseResult<number> {
  const missing = describeMissing(value);
  if (missing) return fail(missing);

  if (typeof value === 'number') {
    return Number.isFinite(value) ? ok(value) : fail(`non-finite number (${value})`);
  }
  if (typeof value === 'string' && NUMERIC_STRING.test(value.trim())) {
    return ok(Number(value.trim()));
  }
  return fail(`non-numeric value (${JSON.stringify(value)})`);
}

export function parseBloodPressure(value: unknown): ParseResult<BloodPressure> {
  const missing = describeMissing(value);
  if (missing) return fail(missing);
  if (typeof value !== 'string') return fail(`expected "systolic/diastolic" string`);

  const match = BLOOD_PRESSURE.exec(value.trim());
  if (!match) return fail(`malformed reading (${JSON.stringify(value)})`);

  const systolic = Number(match[1]);
  const diastolic = Number(match[2]);
  if (systolic <= 0 || diastolic <= 0) return fail(`non-positive reading (${value})`);

  return ok({ systolic, diastolic });
}

export function parseTemperature(value: unknown): ParseResult<number> {
  return parseNumeric(value);
}

export function parseAge(value: unknown): ParseResult<number> {
  const parsed = parseNumeric(value);
  if (parsed.ok && parsed.value < 0) return fail(`negative age (${parsed.value})`);
  return parsed;
}
