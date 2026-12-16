# Task #3 - Testing

Every claim points at a file or a commit; `git show <sha>` shows a commit.

## What and why

Tasks #1 and #2 left a working API whose green tests did not say how much they would notice. Task #3
tests the money logic at every level and measures those tests by branch coverage and mutation
testing ([spec.md](../%233/spec.md)).

## Top 3 discrepancies and cut corners

From [audit.md](../%233/audit.md). Each criterion changed in the spec first (`6aa9a61`), then the
tests (`0752663`); every new test was run against the bug and failed.

| ID          | Discrepancy                                                                                                                                                          | Prompt                                             | Feedback                                                 | Spec change                                                                   | Fix                                                                                                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T3-AI-CUT-1 | T3-AC-7 passed without comparing: the committed report was from a dirty tree on older code, so any numbers were PASS.                                                | [05](../../ai/prompts/%233/05-mutation-report.txt) | A check that did not compare has not passed.             | T3-AC-7-rev2: clean tree, compared with the committed report, else FAIL.      | `0752663`, [report-comparison.mjs](../../scripts/report-comparison.mjs); it then caught coverage of 85.38 or 85.67 % by chance, `b9acc39`; the first report from a clean tree, `22b53a5`, fails AC-7 for want of an older one |
| T3-TEST-2   | The idempotency key could be moved out of the money's transaction with `make verify` and mutation testing green.                                                     | [03](../../ai/prompts/%233/03-unit.txt)            | "In one transaction" includes the key.                   | A unit test of a write records every port call, the key's too.                | `0752663`, [fake-ports.ts](../../tests/support/fake-ports.ts)                                                                                                                                                                 |
| T3-TEST-1   | `<` to `<=` in the postgres statement counts a transfer at `from` twice; `verify`, `test-int`, `e2e` and mutation stayed green: no coverage or mutants see this SQL. | [04](../../ai/prompts/%233/04-integration-e2e.txt) | "At the bounds" must hold for every source of movements. | T3-AC-4-rev2: rows exactly at `from` and `to`; `test-int` runs the scenarios. | `0752663`, [ports.contract.spec.ts](../../tests/integration/ports.contract.spec.ts)                                                                                                                                           |

The other three, in `0752663`: T3-TEST-3 (dropping the note from the request hash stayed green;
T3-AC-6-rev2 varies every field), T3-AI-CUT-2 (`make test-int` now runs the scenarios on PostgreSQL) and
T3-AI-CUT-3 (an unlisted `v8 ignore` lifted a file over its threshold; T3-AC-1-rev2 and a test list
every exclusion).

## How effective the tests are

| Level       | What it catches here                                                     |
| ----------- | ------------------------------------------------------------------------ |
| Unit        | Rules and limits of each service, and what runs inside its transaction   |
| Property    | Sums that must hold for any input: money, statement, transfer, UTC month |
| Integration | SQL, constraints, real serialization retries, 503, the HTTP server       |
| E2E         | The built application: configuration, wiring, `/version`                 |
| Mutation    | Missing assertions: code that runs while no test would notice a change   |

Branch coverage went from 74.92 % to 85.67 %, the mutation score from 73.62 % to 93.66 %. Coverage
alone misled: `accounts.service.ts` had 100 % of its branches covered before this task, yet in the
first mutation run unit and property tests left 36 of its mutants alive. Of the 129 mutants alive then, 98 were real gaps (all killed
now), 11 are equivalent and 20 acceptable, each with its reason in [report.md](../%233/report.md)
(`d2f2ef1`). Mutation testing still missed T3-TEST-2 and T3-TEST-3: it changes the code by its own
rules, and moving a call or dropping a field from a hash is not one of them.

## Key decision: what mutation testing runs

[ADR 0012](../../adr/0012-scope-of-mutation-testing.md) mutates the critical files and lets only
unit and property tests kill. Alternatives: the same files with all tests that need no database
(stopped unfinished after 20 minutes), all of `src/` (3.4 times the mutants, much of it wiring) and
only changed files (a clean clone cannot reproduce the score). The chosen variant took 3.5 minutes
in the spike and points at a missing assertion in a small test. The price is what the audit found:
the rest, the SQL above all, is not measured and needs checks of its own (T3-AI-CUT-2).

## Verification

`make mutation` gives 93.66 % over the threshold of 80 %. `make setup && make report T=3` on a clean
clone writes [report.md](../%233/report.md): overall PASS, criteria T3-AC-1 to T3-AC-7 PASS, the
same coverage and score as the report before it.

Version: the sha that `GET /version` returns equals the one in the report, in its header and its
`/version` section: the commit it was generated from.
