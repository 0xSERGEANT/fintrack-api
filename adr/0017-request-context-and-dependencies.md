---
status: accepted
date: 2026-12-16
---

# 0017 Request context and dependencies

## Context and Problem Statement

A use case needs three things besides its input: initialized resources (the database, the ports),
the user who asked, and the ID of the business process, so that every log line of one request,
each database operation included, can be found by that ID
([spec, Acceptance criteria](../docs/%232/spec.md), T2-AC-9). How do they reach a repository without
10 to 15 parameters on every call?

## Decision Drivers

- No parameter that a function only passes on.
- A line cannot be written without the ID by mistake.
- A missing resource fails at the start, not on a request.
- Who may read a row stays visible in the code.
- `domain/` knows nothing of the mechanism (B2).

## Considered Options

1. DI and AsyncLocalStorage - resources are injected, the ID is in the storage, the user is an
   argument.
2. Explicit context - one `ctx` object with all three as the first argument of every function.
3. Request-scoped providers - Nest builds the services and repositories anew for each request.
4. Effect - dependencies and context in the type of each effect.

## Decision Outcome

Chosen option: "DI and AsyncLocalStorage", because
each of the three goes where a mistake shows. Nest injects the resources once. `nestjs-pino` keeps
the logger of the request in an AsyncLocalStorage, and every Nest `Logger` writes through it. The
user is an ordinary first argument, `userId`, because every query filters by it: it is input of the
rule "only own rows", not context.

The ID is `businessProcessId`, a UUID made by the server for each request and one for the start.
`PrismaService` logs each operation in one place, an extension of the client: its name, rows or the
code of the failure, and time, never the SQL; and for a transaction, committed or rolled back.

## Consequences

- Good, because no function has a parameter for the ID, and a new repository is logged unchanged.
- Good, because retries are visible: each attempt is a transaction line with its code.
- Bad, because an AsyncLocalStorage is invisible in signatures, and work that is started outside a
  request has no ID until it is run in a context, as `main.ts` does for the start.
- Bad, because a request writes a line per operation, up to 8 for a transfer; `LOG_LEVEL=warn`
  leaves the failures only.
- Bad, because a raw query is named by its first table, which is less than the name of its method.

Pros and cons of the rejected options:

- Explicit context: good, because nothing is hidden and a test passes its own; bad, because every
  port and fake gets a parameter that most only pass on, and a forgotten one still compiles in a
  callback.
- Request-scoped providers: good, because the ID is an injected value; bad, because the scope
  spreads to everything that injects one, so the whole graph is built on each request.
- Effect: good, because a missing dependency is a type error; bad, because all services and tests
  would be rewritten in it, next to the DI of Nest.

## Confirmation

T2-AC-9: the journey of `make e2e` sends a transfer to the built application and finds each of its
database operations under one ID, and no operation without an ID. `tests/unit/database-log.spec.ts`
checks that a line holds neither SQL nor arguments.
