# Task #2 - Working application: prototype to database

Every claim points at a file or a commit; `git show <sha>` shows a commit.

## What and why

Task #2 makes the endpoints that task #1 left at 501 work, first on static data and then on
PostgreSQL ([spec.md](../%232/spec.md)). A write must keep the invariants under concurrency, a
retried POST must not create a second record, and a dead database must answer 503, not hang. The
same scenarios S1-S9 run on both storages (T2-AC-1, T2-AC-2).

## Top 3 discrepancies and cut corners

Taken from [audit.md](../%232/audit.md). All six findings were fixed in one commit,
`fix(db): close the task 2 audit findings` (`git log --grep="close the task 2 audit findings"`);
each criterion was reworded in the spec first, as `-rev2` with the old text struck through.

| ID        | Discrepancy                                                                                                                                            | Prompt                                                 | Feedback                                                                   | Spec change                                                                                  | Fix                                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T2-FAIL-1 | A paused database hung every read: only the server had a statement timeout. `GET /accounts` had no answer in 40 s; the demo only stopped the database. | [01-spec](../../ai/prompts/%232/01-spec.txt)           | "Within the timeout" must hold for a silent database, not only a dead one. | T2-AC-6-rev2: the demo also pauses the database; client timeout 0.5 s after the statement's. | `query_timeout` in [prisma.service.ts](../../src/storage/prisma.service.ts); step 2 of `failure-demo.sh`                                                     |
| T2-SCN-1  | Two incomes of 2^63-1 were 201, then every `GET /accounts` of the user answered 500: amounts were checked against BIGINT, balances were not.           | [03-prototype](../../ai/prompts/%232/03-prototype.txt) | A write must not create a state that reads cannot show.                    | Decisions: a balance out of BIGINT range is 409 `balance_out_of_range`.                      | `requireRoom` in [accounts.service.ts](../../src/modules/accounts/accounts.service.ts); [balance-range.spec.ts](../../tests/scenarios/balance-range.spec.ts) |
| T2-QRY-1  | One statement per list, so the SQL counter was green, but the budgets query scanned `transactions` once per budget (51 scans, 372 ms).                 | [04-database](../../ai/prompts/%232/04-database.txt)   | One statement is not "no N+1" if its plan loops over the history.          | T2-AC-3-rev2: no Seq Scan in the EXPLAIN at 10,000 rows; ER names the indexes.               | [indexes.sql](../../prisma/indexes.sql); [query-plans.spec.ts](../../tests/db/query-plans.spec.ts)                                                           |

The other three findings: T2-AI-CUT-1 (the storm test stayed green with one attempt, and 4-7 % of
unrelated writes were 503; now 5 attempts, doubling backoff, T2-AC-4-rev2), T2-AI-CUT-2 (the SQL
count did not see plans; `query-plans.spec.ts`) and T2-AI-CUT-3 (adapter behaviour tested on one
storage only; DoD-14 in [definition-of-done.md](../../standards/definition-of-done.md)). Each new
check was run against the old behaviour and failed: without `requireRoom` 4 of 6 balance-range
tests fail, without the indexes 4 of 8 plan tests fail, with 3 attempts the storm test fails.

## Key decision: PostgreSQL and Prisma, SERIALIZABLE with retry

[ADR 0009](../../adr/0009-postgresql-and-prisma.md) chose PostgreSQL 17 with Prisma 7.10.1 after a
spike. The alternatives: Drizzle (light, but pre-1.0 and off the course stack), Kysely or plain `pg`
(SQL visible, but types and migrations are separate tools), SQLite (no concurrent writers, so no
real conflicts to test) and MongoDB (balances need CHECKs and foreign keys). Prisma won because the
spike met every need: exact `bigint`, interactive SERIALIZABLE transactions, query events for the
counter, and migrations with types from one schema. [ADR 0010](../../adr/0010-write-consistency.md)
builds on it: every write is one SERIALIZABLE transaction, retried on a serialization failure.

The cost is accepted and was met in the audit: aggregates are `$queryRaw` with casts, which lost
type safety (T2-SCN-1 lived there), conflicts are routine and some are false positives
(T2-AI-CUT-1), and errors arrive in two shapes, so one mapper,
[postgres-errors.ts](../../src/storage/postgres-errors.ts), turns them into 503 or 500.
Confirmed by T2-AC-3 and T2-AC-4 in `make test-db`, T2-AC-2 in `make scenarios-db`, and B7 in
`make deps`.

## Dependencies and the ID of a request

[ADR 0015](../../adr/0015-request-context-and-dependencies.md): Nest injects the resources, the user is
the argument `userId`, and the `businessProcessId` lives in an AsyncLocalStorage, so no function
passes it on. Added after the task was merged (T2-LOG-1): until then only the last line of a request
was logged, and no database operation. [database-log.ts](../../src/storage/database-log.ts) logs each of
them in one place; T2-AC-9 reads the log of the built application.

## Verification

`make setup && make report T=2` on a clean clone writes [report.md](../%232/report.md): overall
PASS, every `make verify` and `make verify-db` step PASS, the scenarios 166 of 166 on both storages,
`make failure-demo` PASS (a paused database answers 503 in 5.5 s), `make deps-demo` PASS, criteria
T2-AC-1 to T2-AC-8 PASS.

Version: the sha that `GET /version` returns equals the one the report prints in its `/version`
section and in its header, `git rev-parse HEAD` of the commit it was generated from.
