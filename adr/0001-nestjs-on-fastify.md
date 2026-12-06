---
status: accepted
date: 2026-10-18
---

# 0001 NestJS on Fastify

## Context and Problem Statement

fintrack-api needs an HTTP framework for a modular API whose modules talk to storage through ports
([spec, Modules and interaction](../docs/%231/spec.md)). Task #2 swaps static data for a database and
task #5 extracts a module into a library, so wiring modules to their adapters must be cheap to
change.

## Decision Drivers

- Modules and dependency injection, so that a port can get another adapter without touching callers.
- Request validation and OpenAPI generated from the same schemas (Zod, Swagger).
- Request throughput and test speed: tests call the app in process, without a network port.
- A structure that the course stack and reviewers already know.

## Considered Options

1. NestJS on Fastify - NestJS modules and DI with the Fastify HTTP adapter.
2. Express - the Express framework on its own.
3. Fastify - the Fastify framework on its own, with its plugin system.
4. Hono - a small web-standard framework that runs on several runtimes.

## Decision Outcome

Chosen option: "NestJS on Fastify", because it is the only option with modules and DI built in,
which is what ports need, while Fastify gives a faster HTTP layer than Express and in-process
requests through `inject` for tests.

## Consequences

- Good, because a module's port is bound to its adapter in one place, the Nest module, which is
  what tasks #2 and #5 change.
- Good, because nestjs-zod, Swagger, throttler, terminus and pino integrate as Nest modules.
- Good, because Fastify's `inject` lets the smoke test run without opening a port.
- Bad, because DI depends on decorator metadata: every TypeScript compiler in the toolchain must
  emit it, which constrained the test runner choice.
- Bad, because NestJS 12 is ESM-only, which forced the project onto ES modules.
- Bad, because the Fastify adapter is less common than Express in Nest examples; Express-only
  middleware needs a Fastify counterpart (for example `@fastify/helmet`).
- Bad, because DI hides wiring: a missing provider fails at startup, not at compile time.

Pros and cons of the rejected options:

- Express: good, because it has the largest ecosystem; bad, because it has no modules or DI and is
  slower than Fastify.
- Fastify: good, because it is fast and validates with schemas; bad, because modules, DI and port
  wiring would be our own convention.
- Hono: good, because it is small and Zod-friendly; bad, because it has no DI or module system and
  a smaller ecosystem for this kind of API.

## Confirmation

`createApp` in `src/app.factory.ts` builds the app with `FastifyAdapter`, and the smoke test in
`tests/smoke` boots it and calls `/health` through `inject` in `make verify` and the pre-push hook.
