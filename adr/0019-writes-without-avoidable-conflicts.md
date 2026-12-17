---
status: accepted
date: 2026-12-17
---

# 0019 Writes without avoidable conflicts

## Context and Problem Statement

[ADR 0010](0010-write-consistency.md) runs every write as one SERIALIZABLE transaction and repeats it
after a conflict. Under 50 requests/s the repeats add work when there is already too much, and can
grow into a storm in which up to a third of the writes get 503 ([audit](../docs/%235/audit.md),
T5-PERF-4). Two kinds of conflict were avoidable:

- The transaction looked the `Idempotency-Key` up first. PostgreSQL remembers such a read by the page
  of the index, so writes with different keys conflicted: 30 to 37 of 100 parallel ones were refused.
- Two writes on one account change the same balance, so one of them always fails and repeats.

How do writes avoid them and stay correct?

## Decision Drivers

- Writes on different accounts do not conflict.
- A repeat, a parallel one too, gets the first response; the key and the record commit together.
- A slow moment ends by itself, without a storm.
- With a database that is down, 503 comes in 3 s.

## Considered Options

1. Look up before the transaction, queue per account - the key is read first and saved in the
   transaction; a process runs writes on one account in turn.
2. Claim the key first - the transaction inserts the key, then updates it with the response.
3. READ COMMITTED with row locks - no conflicts of this kind, but locks by hand.
4. More attempts - the same conflicts, retried longer.

## Decision Outcome

Chosen option: "Look up before the transaction, queue per account", because it removes the causes and
leaves the guarantee to the database: SERIALIZABLE and the UNIQUE key decide, as before.

- Key: requests of one process with one key run in turn. When another instance used the key
  meanwhile, the write fails, and a second look returns the response of the winner.
- Account: a write takes the turn of all its accounts at once, so two transfers cannot deadlock. It
  waits 2 s at most, then gets 503 without running. A first version let it run beside the others
  after 500 ms; that started the storm again. When the database stops answering, all who wait get 503.
- Balance: the row of [ADR 0016](0016-stored-account-balance.md) is created with the account, not
  with its first movement, and its table keeps free space, so an update does not touch the index.

## Consequences

- Good, because a burst of writes is neither refused nor repeated.
- Good, because the number of SQL statements does not change.
- Bad, because the queues live in one process: between instances conflicts and retries remain.
- Bad, because the lookup and the write are no longer one snapshot; the second look is needed for
  correctness, not only for speed.
- Bad, because parallel requests with one key wait without a limit, so with a database that is down
  the second one answers later than in 3 s.

Pros and cons of the rejected options:

- Claim the key first: good, because the database alone orders the repeats; bad, because the update
  reads the index again and brings the conflict back.
- READ COMMITTED: good, because nothing is retried; bad for the reasons of ADR 0010.
- More attempts: good, because it is one number; bad, because it adds load to an overload.

## Confirmation

`tests/integration/concurrency.spec.ts`: 100 parallel writes with different keys, one refusal at most
(T2-AC-4). `tests/integration/idempotency.spec.ts`: one key on two instances at once (T2-AC-5).
`tests/unit/turns.spec.ts`: the queue. `make load` with L3 and L4.
