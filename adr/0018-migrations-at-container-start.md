---
status: accepted
date: 2026-12-16
---

# 0018 Migrations at container start

## Context and Problem Statement

The deploy workflow applied the migrations, so the runner of CI held the connection string of the
staging database. [ADR 0014](0014-staging-platform.md) accepted that because the pre-deploy command
of Render is paid. But a runner executes third-party actions and packages, and must not reach a
database; and a migration that ran from a runner on staging says little about another environment.
Where do migrations run, and what about an index that takes an hour to build?

## Decision Drivers

- CI has no access to a database of an environment.
- The same mechanism everywhere, so success on staging predicts success elsewhere.
- The new version gets no traffic before the schema is ready; the old one works until then.
- A long index build does not end in "timeout, restart, timeout".
- Free on Render.

## Considered Options

1. Start of the container - the image migrates, then starts the application; indexes are built
   apart, in the background.
2. Deploy workflow - the runner migrates before the deploy.
3. Pre-deploy command - the platform runs the image once before the release.
4. By hand - the owner migrates before a merge.

## Decision Outcome

Chosen option: "Start of the container", because the connection string stays on the platform and
the mechanism travels in the image. `scripts/start.sh` runs `prisma migrate deploy` and starts the
application only after it. Until then `/health` does not answer, so Render keeps the traffic on the
previous version; a failed migration ends the container, and the release fails.

Three kinds of change are kept apart:

- Structure: `prisma/migrations`, at the start, quick, and compatible with the previous version.
- Indexes on existing tables: `prisma/indexes.sql`, built by `scripts/db-indexes.mjs` with
  `CONCURRENTLY` after the migrations. Nothing waits for it, and an invalid index is rebuilt.
- Data: never in a migration; a script of its own that works in batches. None is needed yet. The
  seed user is created by the application.

The migration `20261207120000_movement_indexes` became the first content of `prisma/indexes.sql`.
A database that has it applied keeps its indexes, and both steps skip them.

## Consequences

- Good, because the secret `DATABASE_URL` leaves GitHub.
- Good, because several containers may start at once: both steps take an advisory lock.
- Bad, because the image holds the Prisma CLI and is larger, and each start, a wake on the free plan
  too, takes a few seconds longer.
- Bad, because the application can change the schema: its database user needs the rights of an owner.
- Bad, because a new version may run before its index exists, so it must be correct without it.

Pros and cons of the rejected options:

- Deploy workflow: good, because the image stays small and the log is in the run; bad, because the
  runner needs the database.
- Pre-deploy command: good, because it runs once per release; bad, because it is for paid services.
- By hand: good, because it needs no code; bad, because it is forgotten.

## Confirmation

`make image` starts the image on an empty database and finds the indexes, and sees it stop when it
cannot migrate (T4-AC-8). `tests/structure/migrations.spec.ts` fails on a migration that indexes an
existing table or changes data.
