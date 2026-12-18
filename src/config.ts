import type { LogLevel } from './shared/logger.ts';

export interface AppConfig {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly pageLimit: number;
  readonly maxRetries: number;
  readonly requestTimeoutMs: number;
  readonly minRequestIntervalMs: number;
  readonly logLevel: LogLevel;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

const DEFAULTS = {
  baseUrl: 'https://assessment.ksensetech.com/api',
  /** The API caps page size at 20; the largest page means the fewest rate-limited calls. */
  pageLimit: 20,
  maxRetries: 6,
  requestTimeoutMs: 10_000,
  minRequestIntervalMs: 1_000,
  logLevel: 'info',
} as const satisfies Omit<AppConfig, 'apiKey'>;

const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

type Env = Readonly<Record<string, string | undefined>>;

function readInt(
  env: Env,
  name: string,
  fallback: number,
  { min, max }: { min: number; max: number },
): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be an integer between ${min} and ${max} (got "${raw}")`);
  }
  return value;
}

function readUrl(env: Env, name: string, fallback: string): string {
  const configured = env[name]?.trim();
  const raw = configured === undefined || configured === '' ? fallback : configured;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error('unsupported protocol');
  } catch {
    throw new ConfigError(`${name} must be an http(s) URL (got "${raw}")`);
  }
  return raw;
}

function readLogLevel(env: Env, name: string, fallback: LogLevel): LogLevel {
  const raw = env[name]?.trim().toLowerCase();
  if (raw === undefined || raw === '') return fallback;
  const level = LOG_LEVELS.find((candidate) => candidate === raw);
  if (!level)
    throw new ConfigError(`${name} must be one of ${LOG_LEVELS.join(', ')} (got "${raw}")`);
  return level;
}

/** Reads and validates configuration from the environment; fails loudly on bad input. */
export function loadConfig(env: Env = process.env): AppConfig {
  const apiKey = env.KSENSE_API_KEY?.trim();
  if (!apiKey) {
    throw new ConfigError('KSENSE_API_KEY is not set. Copy .env.example to .env and add your key.');
  }

  return {
    apiKey,
    baseUrl: readUrl(env, 'KSENSE_BASE_URL', DEFAULTS.baseUrl),
    pageLimit: readInt(env, 'KSENSE_PAGE_LIMIT', DEFAULTS.pageLimit, { min: 1, max: 20 }),
    maxRetries: readInt(env, 'KSENSE_MAX_RETRIES', DEFAULTS.maxRetries, { min: 0, max: 20 }),
    requestTimeoutMs: readInt(env, 'KSENSE_REQUEST_TIMEOUT_MS', DEFAULTS.requestTimeoutMs, {
      min: 100,
      max: 120_000,
    }),
    minRequestIntervalMs: readInt(
      env,
      'KSENSE_MIN_REQUEST_INTERVAL_MS',
      DEFAULTS.minRequestIntervalMs,
      {
        min: 0,
        max: 60_000,
      },
    ),
    logLevel: readLogLevel(env, 'LOG_LEVEL', DEFAULTS.logLevel),
  };
}
