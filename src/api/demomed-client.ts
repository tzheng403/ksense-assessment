import type { AlertReport, RawPatient } from '../domain/types.ts';
import type { Logger } from '../shared/logger.ts';
import { retry } from '../shared/retry.ts';
import { type BackoffPolicy, computeDelayMs, isRetryable } from './backoff.ts';
import { extractPatients, parsePatientPage } from './patient-page.ts';
import type { JsonTransport } from './transport.ts';

export interface DemoMedClientOptions {
  readonly transport: JsonTransport;
  readonly pageLimit: number;
  readonly maxRetries: number;
  readonly backoff: BackoffPolicy;
  readonly sleep: (ms: number) => Promise<void>;
  readonly logger: Logger;
  /** Hard stop in case pagination metadata ever claims there is always a next page. */
  readonly maxPages?: number;
  readonly random?: () => number;
}

export interface PatientFetchResult {
  readonly patients: ReadonlyMap<string, RawPatient>;
  /** Total the server reported, for completeness checks. */
  readonly reportedTotal: number | null;
  readonly pagesFetched: number;
  readonly skippedRecords: number;
}

const DEFAULT_MAX_PAGES = 500;

export class DemoMedClient {
  readonly #options: DemoMedClientOptions;

  constructor(options: DemoMedClientOptions) {
    this.#options = options;
  }

  async fetchAllPatients(): Promise<PatientFetchResult> {
    const { pageLimit, logger, maxPages = DEFAULT_MAX_PAGES } = this.#options;
    const records: unknown[] = [];
    let reportedTotal: number | null = null;
    let page = 1;

    for (; ; page++) {
      const result = await this.#withRetry(`GET /patients page ${page}`, true, async () =>
        parsePatientPage(
          await this.#options.transport.request('GET', 'patients', {
            query: { page, limit: pageLimit },
          }),
          page,
          pageLimit,
        ),
      );

      records.push(...result.records);
      reportedTotal = result.total ?? reportedTotal;
      logger.debug('Fetched patient page', { page, records: result.records.length });

      if (!result.hasNext || result.records.length === 0) break;
      if (page >= maxPages) {
        logger.warn('Stopped paginating at the page cap', { maxPages });
        break;
      }
    }

    const { patients, skipped } = extractPatients(records);
    for (const { reason } of skipped) logger.warn('Skipped patient record', { reason });

    if (reportedTotal !== null && patients.size !== reportedTotal) {
      logger.warn('Patient count differs from the total the API reported', {
        received: patients.size,
        reportedTotal,
      });
    }

    return { patients, reportedTotal, pagesFetched: page, skippedRecords: skipped.length };
  }

  /**
   * Submissions are limited, so a POST is only retried when the server
   * rejected it outright (429); see isRetryable.
   */
  async submitAssessment(report: AlertReport): Promise<unknown> {
    return this.#withRetry('POST /submit-assessment', false, () =>
      this.#options.transport.request('POST', 'submit-assessment', { body: report }),
    );
  }

  #withRetry<T>(label: string, idempotent: boolean, operation: () => Promise<T>): Promise<T> {
    const { maxRetries, backoff, sleep, logger, random } = this.#options;

    return retry(operation, {
      maxRetries,
      sleep,
      shouldRetry: (error) => isRetryable(error, { idempotent }),
      delayMs: (error, retryNumber) => computeDelayMs(error, retryNumber, backoff, random),
      onRetry: ({ error, retry: retryNumber, delayMs }) => {
        logger.warn(`${label} failed, retrying`, {
          retry: `${retryNumber}/${maxRetries}`,
          delayMs,
          error: error instanceof Error ? error.message : String(error),
        });
      },
    });
  }
}
