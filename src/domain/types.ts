/** A patient record exactly as the API returned it: nothing is trusted yet. */
export type RawPatient = Readonly<Record<string, unknown>>;

/** The vital-sign fields that feed the risk score. */
export type VitalField = 'blood_pressure' | 'temperature' | 'age';

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string };

export interface BloodPressure {
  readonly systolic: number;
  readonly diastolic: number;
}

export interface DataQualityIssue {
  readonly field: VitalField;
  readonly reason: string;
  readonly rawValue: unknown;
}

export interface RiskBreakdown {
  readonly bloodPressure: number;
  readonly temperature: number;
  readonly age: number;
}

export interface PatientAssessment {
  readonly patientId: string;
  readonly scores: RiskBreakdown;
  readonly totalScore: number;
  /** Parsed temperature in °F, or null when the reading was unusable. */
  readonly temperatureF: number | null;
  readonly issues: readonly DataQualityIssue[];
}

export interface AlertReport {
  readonly high_risk_patients: readonly string[];
  readonly fever_patients: readonly string[];
  readonly data_quality_issues: readonly string[];
}
