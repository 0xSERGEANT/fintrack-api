# Task #3 - Testing

## What and why

Tasks [1](../%231/spec.md) and [2](../%232/spec.md) left a working API whose green tests do not say
how much they would notice. Task #3 tests the critical logic at every level and measures the tests
by branch coverage and mutation testing.

## Test levels

| Level       | Checks                                      | Dependencies            | Folder              | Make target |
| ----------- | ------------------------------------------- | ----------------------- | ------------------- | ----------- |
| Unit        | `domain/` and services over fake ports      | none                    | `tests/unit`        | `unit`      |
| Property    | Money, statement, budget month (fast-check) | none                    | `tests/property`    | `test`      |
| Integration | Prisma adapters, transactions, HTTP server  | real PostgreSQL         | `tests/integration` | `test-int`  |
| E2E         | One user journey over the network           | built app, PostgreSQL   | `tests/e2e`         | `e2e`       |
| Mutation    | Whether tests notice a change of the logic  | unit and property tests | `reports/mutation`  | `mutation`  |

Existing suites: `smoke` and `scenarios` stay; `db` moves to `integration`, `make test-db` remains.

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

- Metric: branches, measured on the tests that need no database.
- Threshold for each critical file: 90 %.
- Threshold overall: 80 %, over `src/` without `main.ts`, the generated client and
  `adapters/postgres/`, which `make test-int` checks. Balance sums are SQL there.
- Full unit coverage, 100 % of lines and branches: `budgets` (`domain/`, service), because month
  boundaries and category rules branch most there and its ports are easy to fake.

## Mutation testing

- Scope: the critical files above, not all of `src/`, so a run stays short.
- The run fails below a mutation score of 80 %.
- Every surviving mutant gets exactly one class:
    - **Real gap**: a test should notice the change; the test is added.
    - **Equivalent**: behaviour is the same; the report explains why.
    - **Acceptable**: behaviour differs and is deliberately not tested; the report gives the reason.

Scope: [ADR 0012](../../adr/0012-scope-of-mutation-testing.md).

## Out of scope

CI (#4); load testing and profiling (#5); new API behaviour: only tests and minimal fixes of the
bugs they find.

## Acceptance criteria

- **T3-AC-1** Branch coverage of each critical file and overall is at least its threshold; below
  it the run fails.
  Verified by: make target `make coverage`
- **T3-AC-2** Unit tests alone, without database or network, cover 100 % of lines and branches of
  `budgets` (`domain/`, service).
  Verified by: test `T3-AC-2` (`make coverage`)
- **T3-AC-3** Property tests hold: Money keeps precision; opening plus movements is closing; a
  transfer keeps the sum of balances. A failure prints its seed.
  Verified by: test `T3-AC-3` (`make test`)
- **T3-AC-4** Integration tests start PostgreSQL and the HTTP server themselves and check
  adapters, transactions and retries on the real database.
  Verified by: make target `make test-int`
- **T3-AC-5** The built application on a real database passes a journey from sign-in to a
  statement that adds up, and `/version` returns the commit sha.
  Verified by: make target `make e2e`
- **T3-AC-6** The mutation score is at least the threshold, and every mutant not killed, also one
  no test reaches, is classified in `docs/#3/report.md`.
  Verified by: make target `make mutation`
- **T3-AC-7** From a clean clone with Docker running, the report shows the same coverage and
  mutation score.
  Verified by: make targets `make setup` and `make report`
