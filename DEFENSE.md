# fintrack-api defense

Each section defends one task on one page. Every claim points at a file or a commit; `git show <sha>`
shows a commit.

<a id="task-1"></a>

## Task #1 - Foundation and application structure

### What and why

Task #1 fixes the modules, data and data flows of a single-user finance API on NestJS and Fastify
([spec.md#task-1](spec.md#task-1)), with checks that keep them fixed, so later tasks add behaviour
instead of reshaping code. Domain endpoints validate input and answer 501 (T1-AC-5).

### Top 3 discrepancies and cut corners

Taken from [audit.md#task-1](audit.md#task-1). Each was fixed by a spec or standard commit first
and a code commit second.

| ID          | Discrepancy                                                                                                                | Prompt                                             | Feedback                                                                    | Spec or standard change                                                                                                        | Fix                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| T1-STRUCT-1 | Four `domain/` files imported `Money` from the `common` barrel and so reached NestJS; B2 checked direct imports only.      | [07-skeleton](ai/prompts/%231/07-skeleton.txt)     | A domain extracted in task #5 would drag NestJS along.                      | B2: `domain/` does not reach NestJS, even transitively; `common/domain/index.ts` without NestJS; T1-AC-3-rev2.                 | `c7d3460` → `c3f9008` |
| T1-STRUCT-3 | `pino-pretty`, a devDependency, loaded by default, because `NODE_ENV` defaulted to `development`; a production start hung. | [07-skeleton](ai/prompts/%231/07-skeleton.txt)     | A default must be safe in production.                                       | Spec: `NODE_ENV` defaults to `production`, development-only packages load only in `development`; `tests/unit/logging.spec.ts`. | `a95fe12` → `b578fde` |
| T1-AI-CUT-1 | A knip glob made every `src/modules/*/index.ts` an entry, so no unused export of the public APIs could be reported.        | [09-boundaries](ai/prompts/%231/09-boundaries.txt) | An exception for 8 files and every export in them is not a point exception. | `standards/checks.md`: a knip exception names one file or export, no globs over `src/`; public ports carry `@public`.          | `c381668` → `9340433` |

The other three findings only tightened checks that the code already passed: T1-STRUCT-2 (B6, the
graph as an allow-list, `f83c35c`), T1-AI-CUT-2 (T1-AC-7, reader ports only query, `6c4ecde`) and
T1-AI-CUT-3 (T1-AC-4-rev2, `src/` holds only the modules of the spec, `b3ba982`).

### Key decision: modules with ports

[ADR 0002](adr/0002-modules-with-ports.md) puts each domain module in `src/modules/<name>/` with
`domain/`, `ports/`, a service, `http/` and `index.ts`. The alternatives:

- Plain Nest modules: the least code, but services call storage directly, so task #2 would
  rewrite them.
- Full clean architecture: the strictest layers, but a class and mappings per use case are
  ceremony for a one-user API.
- Feature folders: simple, but nothing inside a folder is defined, so no boundary can be checked
  by path.

Modules with ports won because it is the smallest layout where storage sits behind an interface,
`domain/` imports no framework and module boundaries follow from paths: B1-B6 are path rules in
[.dependency-cruiser.cjs](.dependency-cruiser.cjs), and `make deps-demo` breaks each of them.
Reader ports declared by the consumer, such as
[spending.reader.ts](src/modules/budgets/ports/spending.reader.ts), let `budgets` and `statements`
read other modules' data without importing them (B3). The accepted cost: five parts even in a
small module such as `categories`, and a Nest injection token per port from task #2.

### Verification

`make setup && make report T=1` on a clean clone writes [report.md#task-1](report.md#task-1):
overall PASS, every `make verify` step PASS, 122 of 122 tests, `make hooks-demo` 10/10,
`make deps-demo` 11/11, criteria T1-AC-1 to T1-AC-7 PASS.

Version: commit `6b7ab98`, from report.md#task-1. Task #1 has no `/version` endpoint (spec, Out of
scope).
