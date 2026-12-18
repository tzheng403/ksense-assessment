import { parseArgs } from 'node:util';

import { HttpError, MalformedResponseError, NetworkError } from './api/errors.ts';
import { createClient, runAssessment } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { formatRunSummary } from './report/format.ts';
import { createConsoleLogger } from './shared/logger.ts';

const USAGE = `Usage: node src/cli.ts [--json] [--submit]

Fetches every patient, scores risk and prints the alert lists.

  --json     Print only the alert lists as JSON (stdout), for piping.
  --submit   POST the alert lists to /submit-assessment. Attempts are limited,
             so review a dry run first.
  --help     Show this message.

Configuration comes from the environment (see .env.example).`;

const EXIT = { ok: 0, failure: 1, usage: 2 } as const;

async function main(argv: readonly string[]): Promise<number> {
  const { values: flags } = parseArgs({
    args: [...argv],
    options: {
      json: { type: 'boolean', default: false },
      submit: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
  });

  if (flags.help) {
    process.stdout.write(`${USAGE}\n`);
    return EXIT.ok;
  }

  const config = loadConfig();
  const logger = createConsoleLogger(config.logLevel);
  const client = createClient(config, logger);

  logger.info('Fetching patients', { baseUrl: config.baseUrl, pageLimit: config.pageLimit });
  const run = await runAssessment(client);

  process.stdout.write(
    flags.json ? `${JSON.stringify(run.report, null, 2)}\n` : `${formatRunSummary(run)}\n`,
  );

  if (flags.submit) {
    logger.info('Submitting alert lists');
    const result = await client.submitAssessment(run.report);
    process.stdout.write(`\nSubmission response:\n${JSON.stringify(result, null, 2)}\n`);
  } else if (!flags.json) {
    logger.info('Dry run only; re-run with --submit to send these lists');
  }

  return EXIT.ok;
}

function isUsageError(error: unknown): boolean {
  return (
    error instanceof ConfigError ||
    (error instanceof TypeError &&
      'code' in error &&
      String(error.code).startsWith('ERR_PARSE_ARGS'))
  );
}

/** Failures we expect in operation: report them plainly. Anything else is a bug and gets a stack. */
function isOperationalError(error: unknown): boolean {
  return (
    error instanceof HttpError ||
    error instanceof NetworkError ||
    error instanceof MalformedResponseError
  );
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[error] ${message}\n`);

    if (isUsageError(error)) {
      process.exitCode = EXIT.usage;
      return;
    }
    if (!isOperationalError(error) && error instanceof Error && error.stack) {
      process.stderr.write(`${error.stack}\n`);
    }
    process.exitCode = EXIT.failure;
  },
);
