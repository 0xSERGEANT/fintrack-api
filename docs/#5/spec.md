# Task #5 - Performance and a library

## What and why

The checks of tasks [#1](../%231/spec.md) to [#4](../%234/spec.md) say what the API does, not how
fast it does it. #5 finds the bottleneck of the running system in its numbers and moves the most
exposed module into a library with injected dependencies.

## Load scenarios

| ID  | Scenario               | Requests                                                               | Share of MIX |
| --- | ---------------------- | ---------------------------------------------------------------------- | ------------ |
| L1  | accounts with balances | `GET /accounts`                                                        | 30 %         |
| L2  | a page of transactions | `GET /transactions`, half of them of one account, following the cursor | 30 %         |
| L3  | record an expense      | `POST /transactions` with a new `Idempotency-Key`                      | 15 %         |
| L4  | transfer               | `POST /transfers` with a new `Idempotency-Key`                         | 5 %          |
| L5  | budgets of a month     | `GET /budgets/{month}`                                                 | 15 %         |
| L6  | statement of a year    | `GET /statements` of one account                                       | 5 %          |
| MIX | typical use            | L1 to L6 by their shares, 80 % reads                                   | 100 %        |

Data set: one user, 5 accounts of one currency, 20 categories, budgets, 50 000 transactions and
2 000 transfers over 5 years. It is generated from a fixed seed and loaded anew before each run, so
every run reads the same rows.

## Method

| Environment | Setup                                                                            | Load          |
| ----------- | -------------------------------------------------------------------------------- | ------------- |
| local       | the image of #4 limited to 1 CPU and 512 MB, PostgreSQL 17 in Docker, high limit | 50 requests/s |
| staging     | [Render and Neon](../../adr/0014-staging-platform.md) as deployed, the same data | 1 request/s   |

Staging stays under its limit of 100 requests a minute. A run warms up for 30 s and measures for
60 s at a constant arrival rate; each is repeated 3 times. It records `/version` of the target.

Metrics: p50, p95, p99, achieved rate, errors and the spread of p95 between repeats; CPU against
waiting (process CPU, event loop delay and utilisation, time in the database); RAM (RSS, heap).

p95 targets, local: L1 and L2 100 ms; L3, L4 and L5 150 ms; L6 500 ms; MIX 200 ms; no errors.

## Database analysis

- `pg_stat_statements`, reset before each scenario: the statements with the most total time.
- `EXPLAIN (ANALYZE, BUFFERS)` of the statements of each scenario: estimated against actual rows.
- Indexes: those the plans use, those missing and unused. One changes only when a plan and the
  numbers show it.

## The library

The module to extract is chosen from the baseline: its share of the time in MIX, its p95 against
the target and its CPU in the profile. This spec names it after the baseline.

It lives in `packages/<name>` of the pnpm workspace. It knows nothing of Prisma, of NestJS
implementations or of `src/`; its dependencies are injected from outside; its public contract is
typed (`exports` and `.d.ts`).

Decision: the boundary of the module and the design of its DI.

## Out of scope

New API behaviour; publishing to npm; horizontal scaling. There is no frontend, only Swagger at
`/docs`, so Lighthouse and web-vitals do not apply.
