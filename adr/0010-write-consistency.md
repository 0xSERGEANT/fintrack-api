---
status: accepted
date: 2026-12-07
---

# 0010 Write consistency

## Context and Problem Statement

Every write checks state and then changes it, for example "the account is active", then insert
([spec, Data, queries and failures](../docs/%232/spec.md)). Parallel requests must not break the
invariants, and a retried POST must not create a second record. A spike on PostgreSQL 17 with
Prisma 7.10.1 ([ADR 0009](0009-postgresql-and-prisma.md)) ran every write as one SERIALIZABLE
transaction. Two movements and two archivings in parallel kept the invariant (no archived account
with a balance) and 5 conflicts were retried. Six parallel POSTs with one key left one record and
5 replays of one response. Conflicts surfaced in two shapes: a `DriverAdapterError`
"TransactionWriteConflict", and a raw-query error with SQLSTATE 40001 in its metadata. The
transaction client, kept in an `AsyncLocalStorage`, reached repositories across awaits.

## Decision Drivers

- Invariants hold under concurrency without reasoning about locks per scenario.
- Services and `domain/` are the same on the memory and postgres adapters.
- A retry repeats the whole transaction and is safe.
- The database, not a check in code, stops a duplicate key.
- Little code.

## Considered Options

1. SERIALIZABLE with retry - a `TransactionRunner` port; postgres runs a SERIALIZABLE
   transaction and retries it; the key is stored in that transaction.
2. READ COMMITTED with locks - `SELECT ... FOR UPDATE` on the rows each scenario touches.
3. One adapter method per scenario - the adapter runs "transfer" or "archive" as one transaction.
4. Client-generated ID - a PUT with an ID from the client instead of a key.

## Decision Outcome

Chosen option: "SERIALIZABLE with retry", because the database detects the conflicts, so no
scenario names its locks; services stay identical, as the memory runner just calls the function;
and the key row commits or rolls back with the write.

## Consequences

- Good, because a balance is a sum over movements, so there is no row to lock; SERIALIZABLE
  covers it.
- Good, because a crash leaves neither the key nor the record.
- Good, because repositories take no transaction argument: they use the one in the
  `AsyncLocalStorage`.
- Bad, because conflicts are routine and some are false positives (PostgreSQL locks pages of small
  tables, so unrelated accounts conflict); after 5 attempts, with a backoff that doubles from 50 ms,
  the client gets 503.
- Bad, because a transaction function runs again: it must have no effect outside the database.
- Bad, because a repository called outside the runner silently writes outside a transaction.
- Bad, because retry detection depends on two Prisma error shapes.
- Bad, because the memory runner does not isolate, so concurrency is proven only on PostgreSQL.

Pros and cons of the rejected options:

- READ COMMITTED with locks: good, because fewer aborts; bad, because a missed lock is a silent
  race, and archiving against a new movement has no row to lock.
- One adapter method per scenario: good, because no ambient context; bad, because rules move into
  adapters, twice, and ports grow with every scenario.
- Client-generated ID: good, because it needs no key table; bad, because it changes the specified
  POST contract and still needs a body check for 422.

## Confirmation

T2-AC-4 (parallel transfers, expenses and archiving, then the invariants; every kind of write
commits; at most 1 of 100 unrelated writes is 503) and T2-AC-5 (repeat, parallel repeat, other
body) run on PostgreSQL in `make test-db`, part of `make verify-db`. They were revised after the
[audit](../docs/%232/audit.md): with 3 attempts 4-7 % of unrelated writes were 503.
