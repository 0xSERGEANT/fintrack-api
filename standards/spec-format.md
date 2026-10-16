# Spec format

`spec.md` in the repository root is the single specification for the whole course. Each task adds
its own section; code is written against that section and then verified against it.

## Rules

| ID   | Rule                                                                                                                                                           | Why                                                                                   | Verified by                                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| SF-1 | One section per task, opened by `<a id="task-N"></a>` and the heading `## Task #N - <title>`.                                                                  | Other documents link to a task as `spec.md#task-N`; the anchor survives title edits.  | `make lint` (remark-validate-links fails on a link to a missing anchor)   |
| SF-2 | A section fits on one printed page: at most 600 words, Mermaid diagrams not counted.                                                                           | Forces decisions instead of prose and keeps the spec reviewable in one sitting.       | PR review (DoD checklist)                                                 |
| SF-3 | Subsections in this order: `What and why`, task-specific design subsections, `Out of scope`, `Acceptance criteria`.                                            | Every section answers the same questions; scope creep is visible in `Out of scope`.   | PR review (DoD checklist)                                                 |
| SF-4 | A PR for task N changes only the task N section.                                                                                                               | Audit, report and DEFENSE of earlier tasks point at those sections and their commits. | PR review of `git diff main -- spec.md`                                   |
| SF-5 | Each acceptance criterion has the ID `TN-AC-M` and a line `Verified by:` naming a test (`describe` starting with the ID), a hook or a make target.             | A criterion without a check is a wish; the ID links spec, tests and report.           | Tests: `describe` names start with the ID; the task report lists every ID |
| SF-6 | Acceptance criteria are committed in their own commit, before any code of the task.                                                                            | Spec-first: the criteria cannot be fitted to code that already exists.                | `git log` review before the PR (DoD checklist)                            |
| SF-7 | A criterion changed after the audit keeps its number with the suffix `-rev2` (`-rev3`, ...), keeps the old wording struck through and links the audit finding. | Shows what the AI or the author got wrong and how the spec, not a patch, fixed it.    | `make lint` checks the audit link; PR review                              |
| SF-8 | A decision that needs an ADR links to `adr/NNNN-....md`. A plain `Decision: ...` line is allowed only until that ADR is committed.                             | Rationale lives in one place; the spec stays short.                                   | `make lint` checks the ADR link; PR review                                |

## Section skeleton

```markdown
<a id="task-1"></a>

## Task #1 - Foundation and application structure

### What and why

### <task-specific design subsections>

### Out of scope

### Acceptance criteria

- **T1-AC-1** `make verify` passes on a clean clone.
  Verified by: make target `make verify`
- **T1-AC-2-rev2** ~~Old wording.~~ New wording ([audit](audit.md#task-1), T1-AI-CUT-1).
  Verified by: test `T1-AC-2 ...`
```
