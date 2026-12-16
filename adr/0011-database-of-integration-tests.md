---
status: accepted
date: 2026-12-08
---

# 0011 Database of integration tests

## Context and Problem Statement

Integration and E2E tests need a database ([spec, Test levels](../docs/%233/spec.md)). Today the
database tests of task #2 run against the Compose database that the developer starts and migrates
by hand, and that holds their data. A spike (Node 26.3, Docker 29.5.2, Vitest 5.0.5, ES modules,
`@testcontainers/postgresql` 12.2.2) ran the 60 database tests unchanged on a
`postgres:17.12-alpine` container that a Vitest `globalSetup` started and migrated: all passed,
and the container was up and migrated in 12 s on the first run. `pg-mem` 3.0.14 did not run the
first migration (`gen_random_uuid` is missing).

## Decision Drivers

- Real PostgreSQL behaviour: SERIALIZABLE conflicts, CHECK and UNIQUE constraints, query plans.
- Isolation: a run neither sees nor destroys other data.
- No manual steps beyond a running Docker.
- Speed.
- The same command works in CI (task #4).

## Considered Options

1. Testcontainers - a PostgreSQL container per run, started and migrated by `globalSetup`.
2. Docker Compose - the database of task #2, started with `make db-up db-migrate`.
3. pg-mem - an in-process emulation of PostgreSQL.
4. SQLite - an embedded database behind Prisma.
5. Prisma mocks - no database; the client is faked.

## Decision Outcome

Chosen option: "Testcontainers", because it is the only option that gives the real PostgreSQL of
production, empty for every run, with no step before the test command, and it is the course stack.

## Consequences

- Good, because the image tag is the one of `docker-compose.yml`, so tests meet the same server.
- Good, because the port is random: a run does not collide with the development database.
- Bad, because Docker must be running, also for a single integration test.
- Bad, because every run pays the start of the container; the 60 tests took 83 s in the spike.
- Bad, because one container serves the whole run, so test files run one after another and empty
  the tables between them.
- Bad, because it pulls a helper image (`testcontainers/ryuk`) and brings dependencies with install
  scripts (`ssh2`, `cpu-features`, `protobufjs`) that stay blocked in `pnpm-workspace.yaml`.

Pros and cons of the rejected options:

- Docker Compose: good, because it exists and starts once; bad, because it needs manual steps, and
  runs share and empty the developer's data.
- pg-mem: good, because it needs no Docker; bad, because it is not PostgreSQL and the migrations do
  not run on it.
- SQLite: good, because it is fast; bad, because it has other types and no concurrent writers, so
  retries cannot be tested.
- Prisma mocks: good, because they are fastest; bad, because they only repeat our assumptions about
  SQL, constraints and conflicts.

## Confirmation

`make test-int` and `make e2e` start their own PostgreSQL through Testcontainers and pass with no
database running before them (T3-AC-4, T3-AC-5).
