import { HIGH_RISK_MIN_TOTAL, isFever } from './risk-rules.ts';
import type { AlertReport, PatientAssessment } from './types.ts';

const byId = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

function idsWhere(
  assessments: readonly PatientAssessment[],
  predicate: (assessment: PatientAssessment) => boolean,
): string[] {
  return assessments
    .filter(predicate)
    .map((assessment) => assessment.patientId)
    .sort(byId);
}

export function buildAlertReport(assessments: readonly PatientAssessment[]): AlertReport {
  return {
    high_risk_patients: idsWhere(assessments, (a) => a.totalScore >= HIGH_RISK_MIN_TOTAL),
    fever_patients: idsWhere(
      assessments,
      (a) => a.temperatureF !== null && isFever(a.temperatureF),
    ),
    data_quality_issues: idsWhere(assessments, (a) => a.issues.length > 0),
  };
}
