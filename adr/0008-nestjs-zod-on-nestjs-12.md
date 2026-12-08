---
status: accepted
date: 2026-10-19
---

# 0008 nestjs-zod on NestJS 12

## Context and Problem Statement

Request DTOs must be validated and described in OpenAPI at `/docs`
([spec, Acceptance criteria](../docs/%231/spec.md)). The course stack in
[ai/context.txt](../ai/context.txt) names Zod through nestjs-zod, but its latest release, 5.5.0,
declares peer support only up to NestJS 11 and `@nestjs/swagger` 11, while the project runs
NestJS 12 ([ADR 0001](0001-nestjs-on-fastify.md)). A spike with NestJS 12.1.3, Swagger 12.0.2 and
nestjs-zod 5.5.0 on Fastify answered a valid body with 201, an invalid one with 400 listing every
Zod issue, generated the DTO schema with its constraints, and served `/docs`.

## Decision Drivers

- One Zod schema gives the DTO type, request validation and the OpenAPI schema.
- Works with NestJS 12 and `@nestjs/swagger` 12 now.
- The stack of the course.
- Little code of our own to maintain.
- A failure after an upgrade must be caught by our checks, not by users.

## Considered Options

1. nestjs-zod with a peer override - nestjs-zod 5.5.0, with NestJS 12 allowed explicitly for its
   two peers.
2. Own Zod pipe - a small validation pipe and OpenAPI schemas from Zod's `z.toJSONSchema()`.
3. class-validator - decorated DTO classes, the default of NestJS and Swagger.

## Decision Outcome

Chosen option: "nestjs-zod with a peer override", because the spike shows that it works on
NestJS 12 today, it is the course stack, and it needs no validation or OpenAPI code of our own.

## Consequences

- Good, because one schema defines type, validation and documentation, so they cannot drift.
- Good, because the override is explicit and narrow: only nestjs-zod's peers `@nestjs/common` and
  `@nestjs/swagger`, and only major 12, so another mismatch is still reported.
- Bad, because the combination is unsupported upstream: a NestJS or Swagger update can break it,
  and a fix may not come from the maintainers.
- Bad, because the override silences pnpm's warning, so only our tests show such a break.
- Bad, because nestjs-zod's error body is not problem+json; the global filter must map validation
  errors itself.

Pros and cons of the rejected options:

- Own Zod pipe: good, because it has no peer conflict; bad, because validation, error mapping and
  OpenAPI generation become our code, and it departs from the stack.
- class-validator: good, because NestJS and Swagger support it natively; bad, because types and
  rules live in decorators instead of Zod schemas, and it departs from the stack.

## Confirmation

`pnpm-workspace.yaml` allows NestJS 12 for nestjs-zod only. The smoke tests request `/docs-json`
and send an invalid body that must be answered as problem+json, in `make verify` and pre-push.
