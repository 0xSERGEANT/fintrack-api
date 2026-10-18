---
status: accepted
date: 2026-10-17
---

# 0007 Vitest test runner

## Context and Problem Statement

The course stack in [ai/context.txt](../ai/context.txt) names Jest with @swc/jest. After the move
to ES modules ([ADR 0006](0006-es-modules.md)), Jest could load NestJS only with Node's
experimental VM modules flag, and module mocks in ES modules need `jest.unstable_mockModule`. The
runner was replaced in commit `495f893`; this ADR records why, and that it departs from the
course stack.

## Decision Drivers

- ES modules without experimental Node flags.
- Decorator metadata, which NestJS dependency injection needs.
- Module mocking that works in ES modules.
- What task #3 needs: property tests (fast-check), coverage, mutation testing, Testcontainers.
- One set of compiler settings for tests and build.

## Considered Options

1. Vitest - Vitest with Vite's built-in TypeScript transformer.
2. Jest with VM modules - Jest and @swc/jest with `--experimental-vm-modules`.
3. Vitest with unplugin-swc - Vitest compiling TypeScript through swc.
4. node:test - Node's built-in runner with a TypeScript loader.
5. Mocha - Mocha with separate assertion, mocking and coverage tools.

## Decision Outcome

Chosen option: "Vitest", because it runs ES modules natively, mocks modules in ES modules, and its
transformer takes decorator settings from `tsconfig.json`, so DI works without swc.

## Consequences

- Good, because tests run with no Node flags; `pnpm exec vitest run` and `make test` behave alike.
- Good, because `tsconfig.json` is the only place for compiler options, for tests and the build.
- Good, because `vi.mock` works in ES modules, and fast-check, V8 coverage and a Stryker runner
  exist for task #3.
- Bad, because it departs from the course stack, which names Jest.
- Bad, because tests are compiled by Vite's transformer and the build by `tsc`; metadata could
  differ for unusual constructor types, and only the smoke test guards it.
- Bad, because Vitest's file-system transform cache ignores `tsconfig.json` changes, so it is
  disabled in `vitest.config.js` and cold runs are slower.
- Bad, because Vite is one more layer between the tests and Node.

Pros and cons of the rejected options:

- Jest with VM modules: good, because it is the course stack and mature; bad, because ES module
  support needs an experimental flag and module mocks need an unstable API.
- Vitest with unplugin-swc: good, because swc emits metadata like @swc/jest; bad, because it is
  redundant: with it removed, the smoke test passes, and it fails once `emitDecoratorMetadata` is
  off, so Vite's transformer already emits metadata.
- node:test: good, because it has no dependency; bad, because Node's type stripping rejects
  decorators, module mocks are experimental, and there is no Stryker runner.
- Mocha: good, because it is mature and supports ES modules; bad, because loader, mocks and
  coverage are assembled by hand.

## Confirmation

`make test` runs Vitest in `make verify`; the smoke test fails if decorator metadata is missing,
because the health controller's dependency is not injected, and the pre-push hook runs it.
