---
status: accepted
date: 2026-12-16
---

# 0016 Stored account balance

## Context and Problem Statement

Supersedes 0005. [ADR 0005](0005-transfer-and-balance-model.md) derived a balance from the whole
history and expected #5 to revisit it. The baseline shows the cost
([spec, Bottleneck and module](../docs/%235/spec.md)): the sum takes most of the database time, and
every write reads all movements of its account inside a SERIALIZABLE transaction. A transfer stays
what 0005 decided: one row with source, target and amount.

## Decision Drivers

- Reading a balance does not get slower as the history grows.
- A balance cannot disagree with its movements.
- Use cases and ports stay as they are.
- No new process or store.

## Considered Options

1. Stored balance, kept by triggers - a table with one row per account, changed by the database.
2. Stored balance, kept by the application - every write use case updates it through a port.
3. Monthly snapshots - a sum of the closed months plus the movements after them.
4. Derived balance with a covering index - the same sum, read from the index only.

## Decision Outcome

Chosen option: "Stored balance, kept by triggers", because a read is one row, and every writer of
movements, the application, the seed or a manual statement, changes the balance in its own
transaction without knowing about it.

## Consequences

- Good, because the list of accounts and the balance check no longer read the movements.
- Good, because no use case or port changes, and a transfer is still one insert of the application.
- The migration creates the table and fills it in one transaction on purpose, so that no movement
  of money is lost; this is an exception to the rule of task 4.
- Bad, because every movement writes twice, and parallel movements of one account meet on one row:
  one of them is retried ([ADR 0010](0010-write-consistency.md)).
- Bad, because a small table is read by a Seq Scan, which makes SERIALIZABLE see conflicts between
  unrelated accounts.
- Bad, because part of the rule lives in SQL that Prisma does not know and the memory adapter does
  not share: the memory adapter still sums.
- Bad, because a change of the kind of a category or a `TRUNCATE` of the movements alone would leave
  the balance wrong; the API offers neither.

Pros and cons of the rejected options:

- Kept by the application: good, because the rule is in TypeScript and tested without a database;
  bad, because a writer that forgets it corrupts the balance silently.
- Monthly snapshots: good, because they also serve the opening balance of a statement; bad, because
  a movement dated in the past rewrites them, and a balance still sums the open month.
- Covering index: good, because it is one migration and nothing can drift; bad, because the sum
  still grows with the history.

## Confirmation

The test `T5-AC-7 a stored balance equals its movements` (`make test-int`) inserts, changes and
deletes movements and compares every stored balance with the sum; the concurrency test of T2-AC-4
checks balances under parallel writes; `make db-analyze` shows the plans of the reads.
