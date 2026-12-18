import { DEFAULT_BACKOFF } from './api/backoff.ts';
import { DemoMedClient, type PatientFetchResult } from './api/demomed-client.ts';
import { JsonTransport } from './api/transport.ts';
import type { AppConfig } from './config.ts';
import { buildAlertReport } from './domain/alerts.ts';
import { assessPatient } from './domain/assessment.ts';
import type { AlertReport, PatientAssessment, RawPatient } from './domain/types.ts';
import type { Logger } from './shared/logger.ts';
import { sleep } from './shared/retry.ts';

export interface AssessmentRun {
  readonly assessments: readonly PatientAssessment[];
  readonly report: AlertReport;
  readonly fetch: PatientFetchResult;
}

/** Composition root: the only place that knows how the pieces are wired together. */
export function createClient(config: AppConfig, logger: Logger): DemoMedClient {
  const transport = new JsonTransport({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: config.requestTimeoutMs,
    minRequestIntervalMs: config.minRequestIntervalMs,
    sleep,
  });

  return new DemoMedClient({
    transport,
    pageLimit: config.pageLimit,
    maxRetries: config.maxRetries,
    backoff: DEFAULT_BACKOFF,
    sleep,
    logger,
  });
}

export function assessAll(patients: ReadonlyMap<string, RawPatient>): PatientAssessment[] {
  return Array.from(patients, ([id, raw]) => assessPatient(id, raw));
}

export async function runAssessment(
  client: Pick<DemoMedClient, 'fetchAllPatients'>,
): Promise<AssessmentRun> {
  const fetched = await client.fetchAllPatients();
  const assessments = assessAll(fetched.patients);
  return { assessments, report: buildAlertReport(assessments), fetch: fetched };
}
