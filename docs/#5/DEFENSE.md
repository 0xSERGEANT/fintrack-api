# Task #5 - Performance and a library

## What and why

Find the bottleneck of the API in numbers, fix only that, and move the most exposed module into a
library that gets its dependencies from outside ([spec](../%235/spec.md)).

## Where it diverged from the spec

The [audit](../%235/audit.md) has every finding; the top three:

1. A stored balance could drift when the kind of a category changed (T5-LIB-1, from
   [prompt 04](../../ai/prompts/%235/04-fix-adr.txt): a stored value must follow every input). T5-AC-7-rev2,
   `2a5a26f`; fix `d0391f9`, its test failed before the migration.
2. MIX was not stable before the fix (T5-PERF-1): p95 by repeat 526, 34 and 35 ms. The cause is not
   found, so the fix is judged by L1.
3. Staging was not measured (T5-PERF-2): every number is local.

The rest: after the fix only L1 and MIX are reported (T5-AI-CUT-1), `make mutation` was not run
after the critical files moved (T5-AI-CUT-2), and the workspace, move and DI are one commit, `6df2cf8`
(T5-AI-CUT-3). L3 and L4 have no usable "after" numbers.

## The bottleneck

Every balance was a `SUM` over all movements of the account, 91 % of the database time of MIX.

| 50 requests/s         | p50       | p95       | p99       | Spread of p95 | Errors  |
| --------------------- | --------- | --------- | --------- | ------------- | ------- |
| L1 before, `e6cdcc7`  | 2007.3 ms | 2499.8 ms | 2592.8 ms | 6.3 ms        | 52.82 % |
| L1 after, `5c18309`   | 3.5 ms    | 9.9 ms    | 89.4 ms   | 29.3 ms       | 0.00 %  |
| MIX before, `e6cdcc7` | 19.8 ms   | 222.7 ms  | 701.3 ms  | 491.8 ms      | 0.31 %  |
| MIX after, `5c18309`  | 5.1 ms    | 32.4 ms   | 68.5 ms   | 4.3 ms        | 0.00 %  |

- Not noise: on L1 the gain of 2489.9 ms is far above the spread of either run (6.3 and 29.3 ms). On
  MIX the gain is below the spread before the fix, so it proves nothing.
- Waiting, not CPU: under MIX before the fix the balance query was 91 % of the database time, and the
  process used under half of one CPU. The profiles after it show far less time in PostgreSQL; they
  were not taken on a reserved machine, so no exact figure rests on them.
- `EXPLAIN`: the list of accounts went from 24.8 ms over every movement to 0.063 ms over five rows
  of `account_balances` ([ADR 0016](../../adr/0016-stored-account-balance.md), `d19b260`).

## The key decision

[ADR 0015](../../adr/0015-accounts-library-boundary-and-di.md): a core without a framework that gets
its ports through a factory. Rejected: a dynamic Nest module (the library would depend on NestJS), a
DI container (a dependency for three ports), staying in `src/` (no contract). The price: a
hand-written factory provider, a build step, and money and errors live in the package. That the
library knows no implementation is checked by rules L1 and L2 of dependency-cruiser; `make deps-demo`
breaks each on purpose (T5-AC-6).

## How to check

- `make load`, `make profile`, `make db-analyze`.
- `make setup && make report T=5` writes [report.md](../%235/report.md).
- `curl <staging>/version`: staging was not measured for this task.
