# Task #5 - Performance and a library

## What and why

Tasks [#1](../%231/spec.md) to [#4](../%234/spec.md) fix what the API does, not how fast. #5 finds
its bottleneck in numbers and moves the most exposed module into a library with injected
dependencies.

## Load scenarios

| ID  | Scenario                | Requests                                            | Share of MIX |
| --- | ----------------------- | --------------------------------------------------- | ------------ |
| L1  | accounts with balances  | `GET /accounts`                                     | 30 %         |
| L2  | a page of transactions  | `GET /transactions` by cursor, half for one account | 30 %         |
| L3  | record an expense       | `POST /transactions` with a new `Idempotency-Key`   | 15 %         |
| L4  | transfer                | `POST /transfers` with a new `Idempotency-Key`      | 5 %          |
| L5  | budgets of a month      | `GET /budgets/{month}`                              | 15 %         |
| L6  | statement of a year     | `GET /statements` of one account                    | 5 %          |
| MIX | typical use, 80 % reads | L1 to L6 by share                                   | 100 %        |

Data set: one user, 5 accounts of one currency, 20 categories, budgets, 50 000 transactions and
2 000 transfers over 5 years, from a fixed seed, loaded anew before each run.

## Method

| Environment | Setup                                                                            | Load          |
| ----------- | -------------------------------------------------------------------------------- | ------------- |
| local       | the image of #4 limited to 1 CPU and 512 MB, PostgreSQL 17 in Docker, high limit | 50 requests/s |
| staging     | [Render and Neon](../../adr/0014-staging-platform.md) as deployed, the same data | 1 request/s   |

A run warms up for 30 s, measures 60 s at a
constant arrival rate, is repeated 3 times and records `/version` of the target.

p95 targets, local: L1 and L2 100 ms; L3 to L5 150 ms; L6 500 ms; MIX 200 ms; no errors.

## Database analysis

`pg_stat_statements` and `EXPLAIN (ANALYZE, BUFFERS)` per scenario: estimated against actual rows,
indexes used, missing and unused.

## The library

`packages/accounts` of the pnpm workspace holds the domain, service and ports of `accounts`; the
checks of #1 and #3 follow them ([ADR 0015](../../adr/0015-accounts-library-boundary-and-di.md)).

## Bottleneck and module

The local baseline, 50 requests/s, `/version` `e6cdcc7`:

- every balance is a `SUM` over all movements of the account (`balanceSql`), 91 % of database time
  in MIX;
- L1 p95 2500 ms against 100 ms, 53 % errors; L3 and L4 p95 11 s, over 80 % errors.

The module is `accounts`: it owns the balance, and its reads (L1) and write checks (L3, L4) are 50 %
of MIX. Fix, and a new rule on the schema of [#2](../%232/spec.md): triggers keep one balance per
account in `account_balances` ([ADR 0016](../../adr/0016-stored-account-balance.md)).

## Out of scope

New API behaviour; publishing to npm; horizontal scaling; Lighthouse and web-vitals, as there is no
frontend.

## Acceptance criteria

- **T5-AC-1** `make load` repeats L1 to L6 and MIX on the `make seed-load` data and prints
  p50, p95, p99, rate, errors, spread and `/version` of the target.
  Verified by: make target `make load`
- **T5-AC-2** `make profile` takes a CPU profile under MIX and shows CPU against waiting, RSS and
  heap.
  Verified by: make target `make profile`
- **T5-AC-3** The scenario queries have `EXPLAIN (ANALYZE, BUFFERS)` before and after; a Seq Scan of
  a large table stays only with a reason.
  Verified by: make target `make db-analyze`
- **T5-AC-4** After the fix, p95 of the leading scenario beats the baseline by more than the spread
  between repeats, on the same data and method.
  Verified by: make target `make load`
- **T5-AC-5** The chosen module is in `packages/<name>` with a typed public contract (`exports`,
  `.d.ts`); its dependencies come only through DI.
  Verified by: make targets `make typecheck` and `make build`
- **T5-AC-6** The library imports no `src/`, Prisma, database driver or app module.
  Verified by: make targets `make deps` and `make deps-demo`
- **T5-AC-7-rev2** ~~Behaviour is unchanged.~~ The tests of #2 and #3 pass, the library has unit
  tests with fakes, and the database refuses to change the kind of a category, so a stored balance
  cannot drift ([audit](../%235/audit.md), T5-LIB-1).
  Verified by: make targets `make verify`, `make test-int` and `make e2e`
