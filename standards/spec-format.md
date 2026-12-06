# Spec format

Each task has its own specification, `docs/#N/spec.md`; code is written against it and then
verified against it.

## Rules

| ID   | Rule                                                                                                                                                                                                    | Why                                                                                   | Verified by                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| SF-1 | One file per task, `docs/#N/spec.md`, whose only `#` heading is `# Task #N - <title>` with the number of its folder.                                                                                    | Other documents link to a task as `docs/%23N/spec.md`; the path survives title edits. | `make lint` (spec check); remark-validate-links fails on a link to a missing anchor          |
| SF-2 | A file fits on one printed page: at most 600 words, a word being a token with a letter or digit; Mermaid diagrams are not counted.                                                                      | Forces decisions instead of prose and keeps the spec reviewable in one sitting.       | `make lint` (spec check)                                                                     |
| SF-3 | `##` subsections in this order: `What and why`, at least one task-specific design subsection, `Out of scope`, `Acceptance criteria`.                                                                    | Every section answers the same questions; scope creep is visible in `Out of scope`.   | `make lint` (spec check)                                                                     |
| SF-4 | A PR for task N changes only `docs/#N/`; the documents of earlier tasks stay as they were.                                                                                                              | Audit, report and DEFENSE of earlier tasks point at those files and their commits.    | PR review of `git diff main --stat`                                                          |
| SF-5 | Each acceptance criterion starts with the bold ID `TN-AC-M` of its task, numbered 1, 2, 3, ..., and has a line `Verified by:` naming a test (`describe` starting with the ID), a hook or a make target. | A criterion without a check is a wish; the ID links spec, tests and report.           | `make lint` (spec check) for the ID and the line; the task report maps every ID to its check |
| SF-6 | Acceptance criteria are committed in their own commit, before any code of the task.                                                                                                                     | Spec-first: the criteria cannot be fitted to code that already exists.                | `git log` review before the PR (DoD checklist)                                               |
| SF-7 | A criterion changed after the audit keeps its number with the suffix `-rev2` (`-rev3`, ...), keeps the old wording struck through and links the audit finding.                                          | Shows what the AI or the author got wrong and how the spec, not a patch, fixed it.    | `make lint` (spec check) for the struck-through wording and the audit link; PR review        |
| SF-8 | A decision that needs an ADR links to `adr/NNNN-....md`. A plain `Decision: ...` line is allowed only until that ADR is committed.                                                                      | Rationale lives in one place; the spec stays short.                                   | `make lint` checks the ADR link; PR review                                                   |

A link from one document of `docs/#N/` to another goes through the encoded folder
(`../%23N/audit.md`), because remark-validate-links cuts a path at the first raw `#`.

## Spec skeleton

```markdown
# Task #1 - Foundation and application structure

## What and why

## <task-specific design subsections>

## Out of scope

## Acceptance criteria

- **T1-AC-1** `make verify` passes on a clean clone.
  Verified by: make target `make verify`
- **T1-AC-2-rev2** ~~Old wording.~~ New wording ([audit](../%231/audit.md), T1-AI-CUT-1).
  Verified by: test `T1-AC-2 ...`
```
