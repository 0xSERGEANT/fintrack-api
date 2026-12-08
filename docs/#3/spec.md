# Task #3 - Testing

## What and why

Tasks [1](../%231/spec.md) and [2](../%232/spec.md) left a working API whose green tests do not say
how much they would notice. Task #3 tests the critical logic at every level and measures the tests
by branch coverage and mutation testing.

## Test levels

| Level       | Checks                                      | Dependencies             | Folder              | Make target |
| ----------- | ------------------------------------------- | ------------------------ | ------------------- | ----------- |
| Unit        | `domain/` and services over fake ports      | none                     | `tests/unit`        | `unit`      |
| Property    | Money, statement, budget month (fast-check) | none                     | `tests/property`    | `test`      |
| Integration | Prisma adapters, transactions, HTTP server  | real PostgreSQL          | `tests/integration` | `test-int`  |
| E2E         | One user journey over the network           | built app, PostgreSQL    | `tests/e2e`         | `e2e`       |
| Mutation    | Whether tests notice a change of the logic  | tests without a database | `reports/mutation`  | `mutation`  |

Existing suites: `smoke` and `scenarios` stay; `db` moves to `integration`, `make test-db` remains.

Decision: database in integration tests.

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

Decision: scope of mutation testing.

## Out of scope

CI (#4); load testing and profiling (#5); new API behaviour: only tests and minimal fixes of the
bugs they find.
