import type { RawPatient } from '../domain/types.ts';
import { MalformedResponseError } from './errors.ts';

/** One page of patients, independent of which envelope shape the API used. */
export interface PatientPage {
  readonly records: readonly unknown[];
  readonly hasNext: boolean;
  /** Total number of patients across all pages, when the server says so. */
  readonly total: number | null;
}

type JsonObject = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/**
 * The API has been seen returning two envelopes for the same endpoint:
 *
 *   { data: [...], pagination: { page, limit, total, totalPages, hasNext } }
 *   { patients: [...], count, total_records, current_page, per_page }
 *
 * Both are reduced to a PatientPage. When the pagination metadata is missing
 * altogether we fall back to "a full page means there may be more".
 */
export function parsePatientPage(
  body: unknown,
  requestedPage: number,
  requestedLimit: number,
): PatientPage {
  if (!isObject(body)) throw new MalformedResponseError('Patient page is not a JSON object');

  const records = body.data ?? body.patients;
  if (!Array.isArray(records)) {
    throw new MalformedResponseError(
      `Patient page has no record array (keys: ${Object.keys(body).join(', ') || 'none'})`,
    );
  }

  const pagination = isObject(body.pagination) ? body.pagination : body;
  const total = asCount(pagination.total) ?? asCount(pagination.total_records);

  return {
    records,
    total,
    hasNext: inferHasNext(pagination, records.length, total, requestedPage, requestedLimit),
  };
}

function inferHasNext(
  pagination: JsonObject,
  recordCount: number,
  total: number | null,
  requestedPage: number,
  requestedLimit: number,
): boolean {
  if (typeof pagination.hasNext === 'boolean') return pagination.hasNext;

  const totalPages = asCount(pagination.totalPages);
  if (totalPages !== null) return requestedPage < totalPages;

  const limit = asCount(pagination.limit) ?? asCount(pagination.per_page) ?? requestedLimit;
  if (total !== null && limit > 0) return requestedPage * limit < total;

  return recordCount > 0 && recordCount >= requestedLimit;
}

export interface RecordExtraction {
  readonly patients: ReadonlyMap<string, RawPatient>;
  readonly skipped: readonly { readonly reason: string; readonly record: unknown }[];
}

/**
 * Keys records by patient_id. Records we cannot attribute to a patient are
 * skipped (they could never appear in an alert list) and duplicates across
 * pages keep the first copy, so overlapping pages cannot double-count.
 */
export function extractPatients(records: Iterable<unknown>): RecordExtraction {
  const patients = new Map<string, RawPatient>();
  const skipped: { reason: string; record: unknown }[] = [];

  for (const record of records) {
    if (!isObject(record)) {
      skipped.push({ reason: 'record is not an object', record });
      continue;
    }
    const id = typeof record.patient_id === 'string' ? record.patient_id.trim() : '';
    if (id === '') {
      skipped.push({ reason: 'record has no patient_id', record });
      continue;
    }
    if (patients.has(id)) {
      skipped.push({ reason: `duplicate patient_id ${id}`, record });
      continue;
    }
    patients.set(id, record);
  }

  return { patients, skipped };
}
