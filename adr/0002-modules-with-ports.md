---
status: accepted
date: 2026-10-18
---

# 0002 Modules with ports

## Context and Problem Statement

Eight domain modules ([spec, Modules and interaction](../docs/%231/spec.md)) start with static data,
move to a database in task #2, and one of them becomes a library with DI in task #5. The module
layout decides how much of a module those changes touch and whether boundaries can be checked
from file paths alone.

## Decision Drivers

- Changing storage must not change domain rules or services.
- A module must be extractable: a clear public entry and an explicit list of what it needs.
- Domain rules must be testable without NestJS or a database.
- Boundary rules must be checkable automatically, by import paths.
- Little ceremony: the API is small and has one user.

## Considered Options

1. Modules with ports - a Nest module per domain with `domain/`, `ports/`, a service, `http/` and
   `index.ts`.
2. Plain Nest modules - controller, service and storage calls in one module, as in the Nest docs.
3. Full clean architecture - entity, use case, adapter and framework layers, a class per use case.
4. Feature folders - a folder per feature with any structure inside.

## Decision Outcome

Chosen option: "Modules with ports", because it is the smallest layout where storage is behind an
interface, the domain has no framework imports, and every rule of the spec maps to a path pattern
(`domain/`, `ports/*.reader.ts`, `index.ts`).

## Consequences

- Good, because task #2 binds database adapters to the existing ports in each Nest module; domain
  code and services stay as they are.
- Good, because `index.ts` is the module's public API and its ports list what a host must provide,
  which is what task #5 needs to extract it.
- Good, because reader ports declared by the consumer let `budgets` and `statements` read without
  importing other modules and break the `accounts` and `transactions` cycle.
- Bad, because every module has five parts, even a simple one such as `categories`.
- Bad, because ports are TypeScript interfaces that do not exist at runtime, so Nest needs an
  injection token per port.
- Bad, because the same data is read through several reader ports (`accounts` and `statements`
  both read transfers), so similar queries are written more than once.

Pros and cons of the rejected options:

- Plain Nest modules: good, because they are the least code and the most familiar; bad, because
  services call storage directly, so task #2 rewrites them, and the domain is not separable.
- Full clean architecture: good, because it isolates layers most strictly; bad, because a class
  and mappings per use case is ceremony this API does not need.
- Feature folders: good, because they are simple and cohesive; bad, because nothing inside a folder
  is defined, so no boundary rule can be checked by path.

## Confirmation

The boundary rules B1-B5 of the spec are written as dependency-cruiser rules that fail
`make verify`. An acceptance criterion checks that every module of the spec exists with `index.ts`
and `ports/`.
