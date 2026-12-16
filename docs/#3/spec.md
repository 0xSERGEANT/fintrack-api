# Task #3 - Testing

## What and why

Tasks [1](../%231/spec.md) and [2](../%232/spec.md) left green tests that do not say how much they
notice. Task #3 tests the critical logic at every level and measures those tests.

## Test levels

| Level       | Checks                                      | Dependencies            | Folder              | Make target |
| ----------- | ------------------------------------------- | ----------------------- | ------------------- | ----------- |
| Unit        | `domain/` and services over fake ports      | none                    | `tests/unit`        | `unit`      |
| Property    | Money, statement, budget month (fast-check) | none                    | `tests/property`    | `test`      |
| Integration | Adapters, transactions, HTTP, task 2 flows  | real PostgreSQL         | `tests/integration` | `test-int`  |
| E2E         | One user journey over the network           | built app, PostgreSQL   | `tests/e2e`         | `e2e`       |
| Mutation    | Whether tests notice a change of the logic  | unit and property tests | `reports/mutation`  | `mutation`  |

A unit test of a write records every port call, the key's too, inside or outside the transaction.

`smoke` and `scenarios` stay; `db` moves to `integration` (`make test-db` remains).

Database of integration and E2E tests:
[ADR 0011](../../adr/0011-database-of-integration-tests.md).

## Critical logic and coverage

| Logic                 | Files under `src/`                                                     |
| --------------------- | ---------------------------------------------------------------------- |
| Money                 | `common/domain/money.ts`                                               |
| Balance and statement | `modules/transactions/` and `modules/statements/`: `domain/`, services |
| Budget month (UTC)    | `modules/budgets/`: `domain/`, service                                 |
| Archiving             | `modules/accounts/`: `domain/`, service                                |
| Transfer              | `modules/transfers/`: `domain/`, service                               |
| Idempotency           | `common/domain/idempotency.ts`                                         |
| Retries               | `storage/postgres-transaction-runner.ts`, `storage/postgres-errors.ts` |

- Metric: branches, on tests without a database.
- Threshold for each critical file: 90 %. Threshold overall: 80 %, over `src/`.
- Full unit coverage, 100 % of lines and branches: `budgets` (`domain/`, service), where month and
  category rules branch most.

Excluded from coverage:

- `src/main.ts`: starts the application, which `make e2e` runs.
- `src/storage/generated/**`: generated.
- `src/**/adapters/postgres/**`: needs a database; `make test-int` checks the SQL of
  `postgres-balance.reader.ts`, `postgres-movement.reader.ts` and `postgres-spending.reader.ts`.
- `src/storage/postgres-transaction-runner.ts`: `v8 ignore` on a compiler-made branch.

## Mutation testing

- Scope: the critical files only, so a run stays short
  ([ADR 0012](../../adr/0012-scope-of-mutation-testing.md)).
- The run fails below a score of 80 %.
- Every surviving mutant gets one class: **Real gap** (a test is added), **Equivalent** (same
  behaviour) or **Acceptable** (deliberately not tested), the last two with a reason.

## Out of scope

CI (#4); load testing (#5); new API behaviour: only tests and minimal fixes of the
bugs they find.

## Acceptance criteria

- **T3-AC-1-rev2** ~~Branch coverage of each critical file and overall is at least its threshold;
  below it the run fails.~~ The same; every exclusion is listed here and in
  `standards/checks.md` ([audit](../%233/audit.md)).
  Verified by: make target `make coverage`
- **T3-AC-2** Unit tests alone, without database or network, cover 100 % of lines and branches of
  `budgets` (`domain/`, service).
  Verified by: test `T3-AC-2` (`make coverage`)
- **T3-AC-3** Property tests hold: Money keeps precision; opening plus movements is closing; a
  transfer keeps the sum of balances. A failure prints its seed.
  Verified by: test `T3-AC-3` (`make test`)
- **T3-AC-4-rev2** ~~Integration tests start PostgreSQL and the HTTP server themselves and check
  adapters, transactions and retries on the real database.~~ The same; they run the scenarios of
  task 2 on it, and a statement is checked with a transaction and both sides of a transfer exactly
  at `from` and at `to` ([audit](../%233/audit.md)).
  Verified by: make target `make test-int`
- **T3-AC-5** The built application on a real database passes a journey from sign-in to a
  statement that adds up, and `/version` returns the commit sha.
  Verified by: make target `make e2e`
- **T3-AC-6-rev2** ~~The mutation score is at least the threshold, and every mutant not killed,
  also one no test reaches, is classified in `docs/#3/report.md`.~~ The same, and for each field
  of a body sent with an `Idempotency-Key`, a repeat with that field changed is 422 ([audit](../%233/audit.md)).
  Verified by: make target `make mutation`
- **T3-AC-7-rev2** ~~From a clean clone with Docker running, the report shows the same coverage
  and mutation score.~~ From a clean tree it shows the coverage and score of the committed report,
  made from a clean tree on the same code, else it fails
  ([audit](../%233/audit.md)).
  Verified by: make targets `make setup` and `make report`
