import { scoreAge, scoreBloodPressure, scoreTemperature } from './risk-rules.ts';
import type {
  DataQualityIssue,
  ParseResult,
  PatientAssessment,
  RawPatient,
  VitalField,
} from './types.ts';
import { parseAge, parseBloodPressure, parseTemperature } from './vitals.ts';

/**
 * Scores one field: a valid reading goes through its rule, an invalid one
 * scores 0 and is recorded as a data quality issue.
 */
function scoreField<T>(
  field: VitalField,
  raw: RawPatient,
  parse: (value: unknown) => ParseResult<T>,
  score: (value: T) => number,
  issues: DataQualityIssue[],
): { points: number; value: T | null } {
  const rawValue = raw[field];
  const parsed = parse(rawValue);
  if (!parsed.ok) {
    issues.push({ field, reason: parsed.reason, rawValue });
    return { points: 0, value: null };
  }
  return { points: score(parsed.value), value: parsed.value };
}

export function assessPatient(patientId: string, raw: RawPatient): PatientAssessment {
  const issues: DataQualityIssue[] = [];

  const bloodPressure = scoreField(
    'blood_pressure',
    raw,
    parseBloodPressure,
    scoreBloodPressure,
    issues,
  );
  const temperature = scoreField('temperature', raw, parseTemperature, scoreTemperature, issues);
  const age = scoreField('age', raw, parseAge, scoreAge, issues);

  const scores = {
    bloodPressure: bloodPressure.points,
    temperature: temperature.points,
    age: age.points,
  };

  return {
    patientId,
    scores,
    totalScore: scores.bloodPressure + scores.temperature + scores.age,
    temperatureF: temperature.value,
    issues,
  };
}
