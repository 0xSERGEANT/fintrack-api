---
status: accepted
date: 2026-10-18
---

# 0003 Module boundary enforcement

## Context and Problem Statement

The spec defines boundary rules B1-B5 ([spec, Modules and interaction](../docs/%231/spec.md)): imports
only through `index.ts`, no NestJS in `domain/`, read-only `budgets` and `statements`, nobody
imports `transfers`, `common` independent and no cycles. They hold only if a tool fails the build
when they are broken, and the task must show that each rule really fires.

## Decision Drivers

- Every rule B1-B5, cycles included, is expressible as a path rule.
- Works in a single package, without restructuring the repository.
- Runs from make and the git hooks and fails with a non-zero exit code.
- Each rule can be broken on purpose to show that it fires.
- The real dependency graph can be printed and compared with the graph in the spec.

## Considered Options

1. dependency-cruiser - a CLI that validates imports against `from`/`to` path rules.
2. Nx boundaries - Nx project tags with the `enforce-module-boundaries` lint rule.
3. ESLint import rules - boundary and cycle rules from ESLint plugins such as
   `eslint-plugin-boundaries` or `import-x`.
4. Review only - boundaries checked by reading pull requests.

## Decision Outcome

Chosen option: "dependency-cruiser", because it expresses all five rules, cycles included, as path
rules in one file, works on a single package and can print the actual graph.

## Consequences

- Good, because each spec rule becomes one named rule with its own message, so a failure names the
  rule it breaks.
- Good, because cycle detection is built in and covers the whole project.
- Good, because the graph output can be checked against the Mermaid graph in the spec.
- Bad, because it is one more config and one more step in `make verify`, outside ESLint, so the
  editor does not show violations while typing.
- Bad, because rules see files, not symbols: that a reader port has query methods only stays a
  review rule.
- Bad, because its own module resolution must follow TypeScript's, including `.js` extensions in
  ES module imports.

Pros and cons of the rejected options:

- Nx boundaries: good, because tags fit the later library extraction; bad, because it needs an Nx
  workspace with a project per module, which is a large change for one package.
- ESLint import rules: good, because violations show in the editor; bad, because cycle detection
  in ESLint is slow on type-aware setups and the rules are spread over plugin options.
- Review only: good, because it costs nothing; bad, because it cannot show that a rule holds or
  fires, which the task requires.

## Confirmation

A dependency-cruiser rule per spec rule, each with the spec rule in a comment, runs in
`make verify` and the pre-push hook. A demo breaks every rule once and shows the check fails.
