---
status: accepted
date: 2026-10-17
---

# 0006 ES modules

## Context and Problem Statement

NestJS 12, chosen in [ADR 0001](0001-nestjs-on-fastify.md), is published as ES modules only. The
project started as CommonJS, where Node loads NestJS through `require(esm)`, and the first test
runner could load it only with an experimental Node flag. The module format had to be settled
before the module skeleton multiplies the number of files to change. The change was made in commit
`dcb7c8e`; this ADR records why.

## Decision Drivers

- One module format with the framework, without an interop layer on every import.
- No startup failure when a dependency starts using top-level await, which `require(esm)` rejects.
- Tests without experimental Node flags.
- The cost of the change: small now, growing with every module.

## Considered Options

1. Native ES modules - `"type": "module"`, `module: nodenext`, explicit `.js` import extensions.
2. CommonJS with require(esm) - keep CommonJS and let Node load ESM-only packages.
3. NestJS 11 on CommonJS - stay on the previous NestJS major, which is CommonJS.

## Decision Outcome

Chosen option: "Native ES modules", because the framework itself is ESM-only, so ESM removes the
interop layer instead of depending on it, and the change touched about ten files at this point.

## Consequences

- Good, because application, framework and tests use one module format.
- Good, because a dependency with top-level await cannot break startup.
- Good, because Vitest runs ES modules natively, without Node flags.
- Bad, because relative imports need explicit `.js` extensions and directory imports must name
  `index.js`, which is noisier.
- Bad, because ES modules turn an import cycle between decorated classes into a "Cannot access
  before initialization" error; rule B5 of the spec forbids cycles, so the boundary check must
  stay strict.
- Bad, because most NestJS examples are still CommonJS, so some setup has to be adapted.
- Bad, because `__dirname` is gone; code uses `import.meta.dirname`.

Pros and cons of the rejected options:

- CommonJS with require(esm): good, because it needed no change; bad, because every NestJS import
  crosses the interop layer, it breaks on top-level await, and the Jest setup needed
  `--experimental-vm-modules`.
- NestJS 11 on CommonJS: good, because CommonJS NestJS is mature and well documented; bad, because
  a new project would start on the previous major and migrate to ESM later, at a higher cost.

## Confirmation

`package.json` sets `"type": "module"`; with `module: nodenext`, `make typecheck` rejects a
relative import without an extension, and `make build` emits ES modules that the pre-push hook
builds on every push.
