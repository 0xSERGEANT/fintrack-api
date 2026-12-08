---
status: accepted
date: 2026-12-08
---

# 0012 Scope of mutation testing

## Context and Problem Statement

Mutation testing shows whether tests notice a changed line, but costs a test run per mutant
([spec, Mutation testing](../docs/%233/spec.md)). A spike (Stryker 10.1.1 with its Vitest runner,
Vitest 5.0.5, ES modules, 16 logical cores) worked on the decorated NestJS sources. The 14 critical
files gave 489 mutants; all of `src/` gives 1663 in 121 files. With all tests that need no
database, the run on the critical files was stopped unfinished after 20 minutes: static mutants
(38 %) restart suites that import the whole application. With `tests/unit` only it took 3.5 minutes,
and 38 s when repeated with the incremental cache.

## Decision Drivers

- Run time short enough to repeat while writing tests.
- Signal on the critical logic.
- Reproducible: a clean clone gets the same score.
- Little noise from equivalent mutants to classify.

## Considered Options

1. Critical logic, unit and property tests - mutate the files of the spec; only fast tests kill.
2. Critical logic, all tests without a database - the same files, also smoke and scenarios.
3. All of src - mutate every source file.
4. Changed files only - mutate what a branch changed, using the incremental cache.

## Decision Outcome

Chosen option: "Critical logic, unit and property tests", because it is the only measured variant
that finishes in minutes, every mutant is in code whose failure loses or doubles money, and the
list of files is fixed in the spec.

## Consequences

- Good, because a surviving mutant points at a missing assertion in a small test, not in a long
  scenario.
- Good, because the score does not depend on what a branch happened to change.
- Bad, because a behaviour that only a scenario checks counts as not tested: it needs a unit test.
- Bad, because the rest of `src/` (controllers, guards, error filter, adapters) is not measured.
- Bad, because the file list must follow when critical logic moves.
- Bad, because a timed-out mutant counts as killed, and a slower machine may time out others.
- Bad, because static mutants (11 %) still take most of the time.

Pros and cons of the rejected options:

- All tests without a database: good, because scenarios would kill more; bad, because the run is
  too long to be used.
- All of src: good, because nothing is left out; bad, because 3.4 times the mutants, many in wiring
  and declarations, cost time and classification.
- Changed files only: good, because it is the fastest; bad, because the score changes with the
  branch and a clean clone cannot reproduce it.

## Confirmation

`make mutation` mutates exactly the files of the spec and fails below its threshold (T3-AC-6).
