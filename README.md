# Patient Risk Alerts

Fetches every patient from the DemoMed Healthcare API, scores clinical risk from
blood pressure, temperature and age, and produces three alert lists: high-risk
patients, fever patients and patients with data quality issues. The lists can
then be submitted to the assessment endpoint.

TypeScript on Node 24, with **no runtime dependencies**. Node runs the `.ts`
files directly through its built-in type stripping, and tests use the built-in
`node:test` runner. The dev dependencies are TypeScript, ESLint and Prettier,
plus their type definitions and plugins.

## Quick start

```bash
nvm use                       # Node 24 (see .nvmrc)
npm ci
cp .env.example .env          # then set KSENSE_API_KEY

npm run assess                # dry run: fetch, score, print the report
npm run assess -- --json      # alert lists only, as JSON on stdout
npm run submit                # same as assess, then POST the lists
npm run check                 # typecheck + lint + format check + tests
```

`assess` never submits. Submission attempts are limited, so sending the lists
takes the explicit `--submit` flag, after you have looked at a dry run.

| Variable                         | Default                                 | Notes                                  |
| -------------------------------- | --------------------------------------- | -------------------------------------- |
| `KSENSE_API_KEY`                 | required                                | Never committed (`.env` is ignored)    |
| `KSENSE_BASE_URL`                | `https://assessment.ksensetech.com/api` |                                        |
| `KSENSE_PAGE_LIMIT`              | `20`                                    | API maximum; fewer calls to rate-limit |
| `KSENSE_MAX_RETRIES`             | `6`                                     | Per request                            |
| `KSENSE_REQUEST_TIMEOUT_MS`      | `10000`                                 |                                        |
| `KSENSE_MIN_REQUEST_INTERVAL_MS` | `1000`                                  | Client-side pacing                     |
| `LOG_LEVEL`                      | `info`                                  | `debug`, `info`, `warn`, `error`       |

Bad values fail at startup with a clear message (exit code 2) rather than
part-way through a run.

## Design

```
src/
  domain/          pure, synchronous, no I/O
    types.ts         shared types (RawPatient, PatientAssessment, AlertReport...)
    vitals.ts        untrusted value -> ParseResult (never throws)
    risk-rules.ts    scoring thresholds and rules, all in one place
    assessment.ts    one patient -> scores + data quality issues
    alerts.ts        assessments -> the three alert lists
  api/             everything that talks to the network
    transport.ts     one JSON round trip: auth, timeout, pacing, typed errors
    errors.ts        HttpError / NetworkError / MalformedResponseError
    backoff.ts       what to retry and how long to wait
    patient-page.ts  normalises both page envelopes; de-duplicates records
    demomed-client.ts pagination + retries + submission
  shared/          retry loop and logger, not specific to this API
  report/          plain-text report for the terminal
  app.ts           composition root
  config.ts        environment -> validated config
  cli.ts           argument parsing, exit codes, output
```

The domain layer knows nothing about HTTP and the API layer knows nothing about
risk. That keeps the scoring rules testable as plain functions and keeps the
network code reusable for other endpoints.

### Handling bad data

- **Parse, don't validate.** Each vital goes through a parser that returns
  `{ ok: true, value }` or `{ ok: false, reason }`. A failed parse scores 0 for
  that category and is recorded as a data quality issue, along with the field,
  the reason and the raw value. Every bad field is recorded, not just the first,
  so the report shows exactly what is wrong.
- **Strict on purpose.** Numbers and numeric strings (`"98.6"`) are accepted.
  Anything else is rejected: `"TEMP_ERROR"`, `"fifty-three"`, `"98.6F"`, `NaN`,
  booleans, `null`, empty strings, absent keys. Blood pressure must be exactly
  `systolic/diastolic` with both parts positive, so `"150/"`, `"/90"`, `"N/A"`
  and `"120/80/60"` all fail.
- **Valid fields still count.** A patient with a broken blood pressure but a
  high fever keeps their temperature and age points.
- **Records are keyed by `patient_id`.** A record without one cannot appear in
  any alert list, so it is skipped with a warning. Duplicates across pages keep
  the first copy, so a page that overlaps another cannot double-count.

### Handling an unreliable API

What I saw while probing the live API, and how the client deals with each one:

| Observed behaviour                                                            | Handling                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `429` with `{"retry_after": 24}` in the body and no `Retry-After` header      | Wait the time the server asks for (header first, then body), capped at 60s     |
| `500` / `502` / `503`                                                         | Exponential backoff with full jitter (500ms base, 8s cap)                      |
| Two envelopes: `{data, pagination}` and `{patients, total_records, per_page}` | Both normalised to one `PatientPage`; pages may switch shape mid-run           |
| Non-JSON or shapeless `200`                                                   | Treated as transient and retried                                               |
| Rate limit trips after a few quick calls                                      | Requests spaced by 1s, page size 20, so a run is 3 calls and usually 0 retries |

Retries depend on whether the request is safe to repeat. `GET`s retry on any
transient failure. The submission `POST` only retries a `429`, because a `5xx`
or a dropped connection may already have used up one of the limited attempts.
Any other `4xx`, such as a bad API key, fails straight away.

Pagination stops on `hasNext`, then `totalPages`, then `total / limit`, then "a
short page is the last page", in that order, depending on what metadata the
page carries. It also stops on an empty page and at a hard page cap, so bad
metadata cannot cause an endless loop. If the number of unique patients differs
from the total the API reports, the client logs a warning.

## Scoring rules and how I read them

| Category       | 0                      | 1                     | 2                        | 3                       |
| -------------- | ---------------------- | --------------------- | ------------------------ | ----------------------- |
| Blood pressure | sys < 120 and dia < 80 | sys 120-129, dia < 80 | sys 130-139 or dia 80-89 | sys >= 140 or dia >= 90 |
| Temperature    | <= 99.5°F              | 99.6-100.9°F          | >= 101.0°F               |                         |
| Age            | < 40                   | 40-65 inclusive       | > 65                     |                         |

- Systolic and diastolic are staged separately and the higher stage wins.
  Diastolic has no "elevated" band, so `125/80` is Stage 1, not Elevated.
- The band edges use `>=` on the lower bound (`>= 99.6`, `>= 101`), so a value
  like 99.55, which the spec's one-decimal ranges don't cover, counts as normal.
  The fever alert uses the same 99.6 constant, so the "low fever" band and the
  fever list can never disagree.
- Age bands compare the raw value, so 65.5 is "over 65".
- High risk means a total of 4 or more. Fever means a valid temperature of 99.6°F
  or more. An unreadable temperature is a data quality issue, never a fever.

## Tests

```bash
npm test               # 155 tests, about 1s, no network
npm run test:coverage  # about 95% of lines
```

- `tests/domain`: every band edge for each rule, systolic and diastolic in
  different stages, and every invalid or missing example from the brief (each
  scores 0 and is reported).
- `tests/api`: a scripted fake `fetch` covers pagination, `429` with
  `retry_after`, `500`/`502`/`503` backoff, giving up after the retry budget,
  no retry on `401`, mixed envelopes, duplicate records, a malformed `200`, and
  the "don't retry a failed submission" rule.
- `tests/app.test.ts`: a golden end-to-end test. The 47 records the live API
  served run through the real client against a fake server that rate-limits
  page 2, returns `503` twice on page 4 and switches envelope every third page.
  The expected lists were worked out by hand.

## How I verified this

**By hand**

- Before writing any code I called the API with `curl` close to 30 times, to see
  real failures rather than guess at them. That is how I found the alternate
  `{patients, total_records, ...}` envelope, the `retry_after` field in the
  body of a `429` (there is no `Retry-After` header), `502 Bad gateway`
  responses, the missing `DEMO011`, the `blood_pressure` key absent from
  `DEMO036`, and the fact that the patient data stays the same between calls.
- I worked out the score of all 47 patients by hand from the rules, separately
  from the code, and wrote the result into the golden test before running the
  code against it. It matched first time. That gave 20 high-risk, 9 fever and 8
  data quality patients.
- I ran `npm run assess` against the live API. It fetched 47 of the 47 reported
  patients in 3 calls and produced exactly the hand-computed lists.
- I submitted once, after both of the checks above agreed. The result was
  100% (20/20, 9/9, 8/8) on the first attempt.
- I checked the CLI's failure paths: no API key (clear message, exit 2), an
  unknown flag (exit 2), a wrong API key (one `401` call, no retries, exit 1),
  and `--json` piped through `jq`.

**Edge cases I tried on purpose**

- Values at each band edge: 119/120/129/130/139/140 systolic, 79/80/89/90
  diastolic, 99.5/99.6/100.9/101.0°F, ages 39/39.9/40/65/65.5/66.
- Mixed blood pressure stages (`125/82`, `115/95`, `150/70`, `135/92`), and
  `125/80`, where the "elevated" wording is easy to misread.
- Numeric strings (`"67"`, `" 101.2 "`) accepted. Units (`"98.6F"`,
  `"120/80 mmHg"`), `NaN`, `Infinity`, booleans, objects, negative ages and
  zero or negative blood pressure rejected.
- A patient who is high-risk, feverish and has a data quality issue at once
  appears in all three lists.
- IDs sort naturally (`DEMO2` before `DEMO10`).

**What I would test next with more time**

- Clinically impossible but well-formed values: a systolic reading at or below
  the diastolic, a temperature of 50°F or 150°F, an age of 200. Right now they
  are scored as given. I would ask the product owner whether they should count
  as data quality issues.
- Property-based tests (e.g. `fast-check`) asserting that scores are
  monotonic: raising a reading never lowers its score.
- A soak test against the live API to measure real retry counts and tune the
  pacing and backoff defaults.
- Timeouts tested with a fake clock, and a whole-run deadline so a stuck API
  can't hold the CLI for minutes.
- Contract tests that pin the two envelope shapes, so a third shape shows up as
  a clear failure instead of a generic "malformed" retry.

## AI usage

**Tool:** Claude Code (Anthropic), used in the terminal as a pair programmer.

**What I used it for:** most of the hands-on work. It probed the live API with
`curl`, set up the project, wrote the code and tests, scored the 47 patients
by hand for the golden test, and drafted this README. The order of work was:
look at the real API first, write tests alongside each piece of code, and run
typecheck, lint and the tests before each code commit. Checking the live run
against the hand-scored lists before spending a submission attempt was a
deliberate step.

**Things it got wrong, and how they were caught:**

- **Wrong TypeScript version.** Its first pick was TypeScript 7, because that
  is npm's `latest` tag, but typescript-eslint only supports versions below
  6.1. Checking the peer dependencies before installing caught this, so the
  project is pinned to 6.0.3.
- **Messy error output.** The first version of the CLI printed a full stack
  trace when given a wrong API key, with the error message appearing twice. A
  wrong key is a normal failure, not a bug, so this was just noise. It showed
  up when that case was run by hand against the live API. Now stack traces
  only print for unexpected errors.
- **A false claim in the README.** An early draft said the hand scoring was done
  "on paper", which wasn't true. It is now worded accurately.

## Security

- The API key is only ever read from the environment. `.env` is git-ignored
  and only `.env.example` (with no key) is committed.
- The key is sent only in the `x-api-key` header. It is never logged and never
  included in error messages.
