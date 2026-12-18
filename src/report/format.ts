import type { AssessmentRun } from '../app.ts';
import type { PatientAssessment } from '../domain/types.ts';

const byId = (a: PatientAssessment, b: PatientAssessment) =>
  a.patientId.localeCompare(b.patientId, 'en', { numeric: true });

function table(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = headers.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => (row[column] ?? '').length)),
  );
  const line = (cells: readonly string[]) =>
    cells
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join('  ')
      .trimEnd();

  return [line(headers), line(widths.map((width) => '-'.repeat(width))), ...rows.map(line)].join(
    '\n',
  );
}

/** Plain-text summary for a person reading the terminal. */
export function formatRunSummary(run: AssessmentRun): string {
  const rows = [...run.assessments]
    .sort(byId)
    .map((assessment) => [
      assessment.patientId,
      String(assessment.scores.bloodPressure),
      String(assessment.scores.temperature),
      String(assessment.scores.age),
      String(assessment.totalScore),
      assessment.issues.map((issue) => `${issue.field}: ${issue.reason}`).join('; '),
    ]);

  const { report, fetch } = run;
  const list = (ids: readonly string[]) => (ids.length > 0 ? ids.join(', ') : '(none)');

  return [
    `Fetched ${fetch.patients.size} patients over ${fetch.pagesFetched} page(s)` +
      (fetch.reportedTotal === null ? '' : ` (API reported ${fetch.reportedTotal})`) +
      (fetch.skippedRecords > 0 ? `, skipped ${fetch.skippedRecords} unusable record(s)` : ''),
    '',
    table(['Patient', 'BP', 'Temp', 'Age', 'Total', 'Data quality issues'], rows),
    '',
    `High risk (total >= 4)   [${report.high_risk_patients.length}]: ${list(report.high_risk_patients)}`,
    `Fever (>= 99.6°F)        [${report.fever_patients.length}]: ${list(report.fever_patients)}`,
    `Data quality issues      [${report.data_quality_issues.length}]: ${list(report.data_quality_issues)}`,
  ].join('\n');
}
