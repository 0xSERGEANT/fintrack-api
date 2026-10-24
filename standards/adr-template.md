# ADR template

Architecture decisions are recorded as ADRs in the [MADR](https://adr.github.io/madr/) format in
`adr/`, one file per decision.

## Rules

| ID    | Rule                                                                                                                                                       | Why                                                                                    | Verified by                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ADR-1 | File name `adr/NNNN-kebab-case-title.md`; `NNNN` is sequential across the whole course and never reused.                                                   | A number is a stable reference from spec, DEFENSE and other ADRs.                      | `make lint` (ADR check)                                                            |
| ADR-2 | An ADR has front matter (`status`, `date`), a `# NNNN Title` heading, every section of the template below in that order, and at most 600 words (one page). | The same structure makes ADRs comparable; one page keeps them focused on the decision. | `make lint` (ADR check)                                                            |
| ADR-3 | At least three real options are considered, the chosen one is among them, and each has honest pros and cons, including the chosen one.                     | A decision without real alternatives or without known downsides cannot be defended.    | `make lint` (ADR check) for the count and the chosen option; PR review for honesty |
| ADR-4 | `Confirmation` names the test, hook, make target or rule that checks the decision is followed.                                                             | A decision nobody checks drifts away from the code.                                    | PR review; the named check runs in `make verify`                                   |
| ADR-5 | An accepted ADR is never edited. A change of mind is a new ADR with `Supersedes NNNN`; the old one changes only its status to `superseded by NNNN`.        | The history of decisions stays readable, and links from older documents stay true.     | `make lint` (the successor must exist); PR review of `git diff main -- adr/`       |
| ADR-6 | If the spec refers to the decision, the ADR and the spec link to it are committed together.                                                                | Spec and rationale never disagree in any commit.                                       | `make lint` (the spec link must resolve)                                           |

## Template

```markdown
---
status: accepted # proposed | accepted | superseded by NNNN
date: YYYY-MM-DD
---

# NNNN Title of the decision

## Context and Problem Statement

What forces the decision, in two or three sentences. Link the spec section.

## Decision Drivers

- Driver that the options are compared by.

## Considered Options

1. Option A - one line.
2. Option B - one line.
3. Option C - one line.

## Decision Outcome

Chosen option: "Option A", because <the drivers it satisfies best>.

## Consequences

- Good, because ...
- Bad, because ... (every option has a cost; name it)

Pros and cons of the rejected options, one line each:

- Option B: good, because ...; bad, because ...
- Option C: good, because ...; bad, because ...

## Confirmation

How the decision is checked: test, hook, make target or lint rule.
```
