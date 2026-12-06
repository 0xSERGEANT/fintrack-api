---
status: accepted
date: 2026-12-07
---

# 0009 PostgreSQL and Prisma

## Context and Problem Statement

Task #2 replaces static data with a database ([spec, Data, queries and failures](../docs/%232/spec.md)):
exact `bigint` amounts, CHECK and UNIQUE constraints, SERIALIZABLE transactions and a countable SQL
log. A spike (Node 26.3, PostgreSQL 17 in Docker, Prisma 7.10.1 with `@prisma/adapter-pg` 7.10.1,
`pg` 8.23.1, NestJS 12.1.3 on Fastify) showed: 2^63-1 round-trips as `bigint` through a model and
`$queryRaw`; a CHECK violation arrives as P2039 around SQLSTATE 23514; a SERIALIZABLE conflict
arrives as a `DriverAdapterError` named `TransactionWriteConflict`, not as a Prisma error code; one
query event fires per statement; a Nest provider extending `PrismaClient` answered 200. The
generated client is TypeScript with `.js` import specifiers, built by `tsc` under NodeNext.
`SUM(bigint)` is `numeric`, so aggregates must be cast. The `latest` tag of `prisma` is a release
candidate (8.0.0-rc.40), so 7.10.1 is pinned.

## Decision Drivers

- Transactions with an isolation level, for the write-consistency decision.
- `bigint` without loss (ADR 0004).
- CHECK and UNIQUE constraints, so the database holds the invariants it can.
- Migrations kept in git.
- Types derived from the schema.
- A query log to count SQL per request (T2-AC-3).
- The stack of the course.

## Considered Options

1. PostgreSQL and Prisma - PostgreSQL 17 with Prisma 7.10.1 and its `pg` driver adapter.
2. PostgreSQL and Drizzle - drizzle-orm 0.45.4 over `pg`.
3. PostgreSQL and Kysely or pg - a typed query builder (0.29.9), or plain `pg` with SQL.
4. SQLite and Prisma - an embedded database, no server to run.
5. MongoDB - documents instead of tables.

## Decision Outcome

Chosen option: "PostgreSQL and Prisma", because the spike met every driver: exact `bigint`,
interactive SERIALIZABLE transactions, query events, and migrations and types from one schema; it
is the course stack.

## Consequences

- Good, because the Prisma schema yields types and the first migration in git; CHECKs it cannot
  express are SQL in the same migration.
- Good, because `bigint` never passes through `number`.
- Bad, because the generated client is not in git: `prisma generate` must run before typecheck
  and build, and the install runs scripts that pnpm must allow.
- Bad, because errors arrive in two shapes (known request error, driver adapter error); one
  mapper must translate them.
- Bad, because aggregates need `$queryRaw` with casts, which loses type safety.
- Bad, because the toolchain is heavy (156 packages in the spike).

Pros and cons of the rejected options:

- PostgreSQL and Drizzle: good, because it is light and SQL-like; bad, because it is pre-1.0 and
  off the course stack.
- PostgreSQL and Kysely or pg: good, because SQL stays visible; bad, because types and migrations
  are separate tools, or hand-written.
- SQLite and Prisma: good, because no server is needed; bad, because it differs from production
  and has no concurrent writers, so T2-AC-4 would not test real conflicts.
- MongoDB: good, because documents are flexible; bad, because balances need foreign keys, CHECKs
  and multi-document transactions, which are relational.

## Confirmation

`make test-db` runs T2-AC-3 (SQL per request, from query events) and T2-AC-4 (constraints and
concurrency) on PostgreSQL; `make scenarios-db` runs all scenarios on it. Rule B7 keeps the ORM in
the postgres adapters and `storage`, checked by `make deps`.
