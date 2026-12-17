# Task #2 - Working application: prototype to database

## What and why

Make the 501 endpoints of [task 1](../%231/spec.md) work, on static data, then PostgreSQL.

## Scenarios

| ID  | Request                           | Success           | Errors                               |
| --- | --------------------------------- | ----------------- | ------------------------------------ |
| S1  | POST /auth/login                  | 200 token         | 400, 401                             |
| S2  | GET /users/me                     | 200 user          | 401                                  |
| S3  | GET, POST /accounts               | 200 balances; 201 | 400                                  |
| S4  | POST /accounts/:id/archive        | 204               | 404, 409                             |
| S5  | GET, POST /categories             | 200; 201          | 400                                  |
| S6  | GET, POST /transactions           | 200 page; 201     | 400, 404, 409 archived or range, 422 |
| S7  | GET, POST /transfers              | 200 page; 201     | 400, 404, 409, 422                   |
| S8  | PUT /budgets, GET /budgets/:month | 200 usage         | 400, 404, 409                        |
| S9  | GET /statements                   | 200 statement     | 400, 404                             |

## Decisions and errors

- One seeded user; public: `/auth/login`, `/health`, `/docs`, `/version`.
- Balance may be negative; archiving needs zero, repeated: 204. Balance out of BIGINT range:
  409 `balance_out_of_range`.
- Lists: `limit`, `cursor`. Money: strings ([ADR 0004](../../adr/0004-money-representation.md)).

| Status | When                         |
| ------ | ---------------------------- |
| 400    | Validation.                  |
| 401    | Bad token or credentials.    |
| 404    | Unknown or foreign ID.       |
| 409    | Conflict; key still running. |
| 422    | Same key, other body.        |
| 503    | Source down; `Retry-After`.  |
| 429    | Throttled.                   |
| 500    | No details.                  |

## Data, queries and failures

[ADR 0009](../../adr/0009-postgresql-and-prisma.md).

```mermaid
erDiagram
    users ||--o{ accounts : owns
    users ||--o{ categories : owns
    accounts ||--o{ transactions : has
    categories ||--o{ transactions : classifies
    categories ||--o{ budgets : limits
    accounts ||--o{ transfers : "from, to"
    users {
        uuid id PK
        text email UK
        text password_hash
    }
    accounts {
        uuid id PK
        uuid user_id FK
        text name
        char3 currency
        timestamptz archived_at
    }
    categories {
        uuid id PK
        uuid user_id FK
        text name
        text kind "CHECK income or expense"
    }
    transactions {
        uuid id PK
        uuid account_id FK "index with occurred_at, id"
        uuid category_id FK "index with occurred_at"
        bigint amount_minor "CHECK > 0"
        timestamptz occurred_at "index with id, newest first"
        text note "optional"
    }
    transfers {
        uuid id PK
        uuid from_account_id FK "CHECK differs from to"
        uuid to_account_id FK
        bigint amount_minor "CHECK > 0"
        timestamptz occurred_at "index per account; with id, newest first"
    }
    budgets {
        uuid id PK
        uuid category_id FK "UK with month"
        text month "CHECK YYYY-MM"
        char3 currency "spent counts this currency"
        bigint limit_minor "CHECK > 0"
    }
    idempotency_keys {
        text key PK
        text request_hash
        int status_code
        jsonb response
        timestamptz created_at
    }
```

| Scenario      | SQL                                     | Count | Transaction |
| ------------- | --------------------------------------- | ----- | ----------- |
| S1-S3, S5-S7  | select, with aggregate for lists        | 1     | no          |
| S3, S5 create | insert                                  | 1     | yes         |
| S4            | select, aggregate, update               | 3     | yes         |
| S6 create     | key, 2 parents, balance, insert, key    | 6     | yes         |
| S7 create     | key, 2 parents, 2 balances, insert, key | 7     | yes         |
| S8            | category, upsert; one join              | 2; 1  | yes; no     |
| S9            | account, opening, movements             | 3     | snapshot    |

[ADR 0010](../../adr/0010-write-consistency.md),
[0019](../../adr/0019-writes-without-avoidable-conflicts.md).

- Retry serialization failure and deadlock: 5 attempts, 50 ms backoff doubling, then 503.
- `Idempotency-Key` on S6, S7 POST: key, hash, response stored in that transaction; UNIQUE
  stops duplicates; a parallel one gets the first response.
- Timeouts: connect 2 s, statement 5 s, client 0.5 s later. Down: 503, `Retry-After: 5` in 3 s;
  paused: in 6 s.
- `/health`: liveness; `/health/ready`: database.
- No SQL, stack or `DATABASE_URL` in responses or logs.

## Adapters and boundaries

| Module  | Responsibility                                     |
| ------- | -------------------------------------------------- |
| storage | Memory database, Prisma client, TransactionRunner. |

- Per module: `adapters/memory/`, `adapters/postgres/`; memory shares `storage`.
- `STORAGE=memory|postgres`, default postgres; memory is refused in production.
- **B7** ORM only in `adapters/postgres/`, `storage/`.
- **B8** `adapters/` imported only by `<name>.module.ts`.
- **B9** `adapters/`, `storage/` import no domain module.

## Out of scope

CI, coverage, caching.

## Acceptance criteria

- **T2-AC-1** S1-S9 pass with no database, errors as problem+json without stack or SQL.
  Verified by: make target `make scenarios`
- **T2-AC-2** The same scenarios pass unchanged on a clean migrated PostgreSQL.
  Verified by: make target `make scenarios-db`
- **T2-AC-3-rev2** ~~No N+1: SQL per list or aggregate request is equal for 1 and 50 rows, within
  budget.~~ The same, and at 10,000 rows no Seq Scan on transactions or transfers ([audit](../%232/audit.md)).
  Verified by: test `T2-AC-3` (`make test-db`)
- **T2-AC-4-rev2** ~~Under concurrency no movement on an archived account, no archive with a
  balance; the database rejects amount <= 0, a self-transfer, a second budget per category and
  month.~~ The same, every write commits, and at most 1 of 100 unrelated writes is 503 ([audit](../%232/audit.md)).
  Verified by: test `T2-AC-4` (`make test-db`)
- **T2-AC-5** Repeated POST, same key and body: first response, one record, also in parallel; other
  body: 422.
  Verified by: test `T2-AC-5` (`make test-db`)
- **T2-AC-6-rev2** ~~Database stopped: 503 with `Retry-After` within the timeout, `/health/ready`
  fails; restored, success without restart.~~ The same when paused
  ([audit](../%232/audit.md)).
  Verified by: make target `make failure-demo`
- **T2-AC-7** `STORAGE` defaults to postgres, memory in production fails at start; `/version`
  returns the commit sha.
  Verified by: test `T2-AC-7`
- **T2-AC-8** B7-B9 have 0 violations; each fires on a deliberate violation.
  Verified by: make targets `make deps` and `make deps-demo`
- **T2-AC-9** Every log line of a request, database operations and results included, has one ID
  ([ADR 0017](../../adr/0017-request-context-and-dependencies.md)).
  Verified by: test `T2-AC-9` (`make e2e`)
