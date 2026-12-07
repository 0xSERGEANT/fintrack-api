# Task #2 - Working application: prototype to database

## What and why

Task #2 makes the 501 endpoints of [task 1](../%231/spec.md) work on static data first. Then
PostgreSQL replaces it, with consistent writes and 503 on outage.

## Scenarios

| ID  | Request                           | Success                         | Errors                                      |
| --- | --------------------------------- | ------------------------------- | ------------------------------------------- |
| S1  | POST /auth/login                  | 200 token                       | 400, 401                                    |
| S2  | GET /users/me                     | 200 user                        | 401                                         |
| S3  | GET, POST /accounts               | 200 balances; 201               | 400                                         |
| S4  | POST /accounts/:id/archive        | 204                             | 404, 409 balance                            |
| S5  | GET, POST /categories             | 200; 201                        | 400                                         |
| S6  | GET, POST /transactions           | 200 page; 201                   | 400, 404, 409 archived, 422                 |
| S7  | GET, POST /transfers              | 200 page; 201                   | 400 same account or currency, 404, 409, 422 |
| S8  | PUT /budgets, GET /budgets/:month | 200 limit, spent, remaining     | 400, 404, 409 income category               |
| S9  | GET /statements                   | 200 opening, movements, closing | 400 from after to, 404                      |

Replaces the 501 part of T1-AC-5.

## Decisions and errors

- One seeded user; public: `/auth/login`, `/health`, `/docs`, `/version`.
- Balance may be negative; archiving needs zero, repeated gives 204.
- Lists: `limit`, `cursor`. Money: strings ([ADR 0004](../../adr/0004-money-representation.md)).

| Status | When                            |
| ------ | ------------------------------- |
| 400    | Validation.                     |
| 401    | Bad token or credentials alike. |
| 404    | Unknown or foreign ID.          |
| 409    | Conflict; key still running.    |
| 422    | Same key, other body.           |
| 429    | Throttled.                      |
| 503    | Source down; `Retry-After`.     |
| 500    | No details.                     |

## Data, queries and failures

Database and ORM: [ADR 0009](../../adr/0009-postgresql-and-prisma.md).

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
        uuid category_id FK
        bigint amount_minor "CHECK > 0"
        timestamptz occurred_at
        text note "optional"
    }
    transfers {
        uuid id PK
        uuid from_account_id FK "CHECK differs from to"
        uuid to_account_id FK
        bigint amount_minor "CHECK > 0"
        timestamptz occurred_at "index per account"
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

Database: amount > 0, distinct transfer accounts, one budget per month, keys. Code: active
accounts, one currency, expense category, zero balance.

| Scenario        | SQL                         | Count | Transaction |
| --------------- | --------------------------- | ----- | ----------- |
| S1, S2          | select user                 | 1     | no          |
| S3, S5-S7 lists | select with aggregate       | 1     | no          |
| S3, S5 create   | insert                      | 1     | yes         |
| S4              | select, aggregate, update   | 3     | yes         |
| S6, S7 create   | key, parents, insert, key   | 4     | yes         |
| S8              | category, upsert; one join  | 2; 1  | yes; no     |
| S9              | account, opening, movements | 3     | snapshot    |

Write consistency: [ADR 0010](../../adr/0010-write-consistency.md).

- One SERIALIZABLE transaction per write.
- Retry only serialization failure and deadlock: 3 attempts, 50 ms backoff, then 503.
- `Idempotency-Key` on S6, S7 POST: key, body hash, response stored in the write transaction;
  UNIQUE stops duplicates; parallel duplicate: first response or 409.
- Timeouts: connect 2 s, statement 5 s. Database down: 503, `Retry-After: 5`, within 3 s.
- `/health`: liveness; `/health/ready`: database; the pool reconnects.
- No SQL, stack or `DATABASE_URL` in responses, logs.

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

CI, Dockerfile (#4); Testcontainers, coverage, mutation, property tests (#3); load, profiling,
caching (#5); new modules.

## Acceptance criteria

- **T2-AC-1** S1-S9 pass with no database, errors as problem+json without stack or SQL.
  Verified by: make target `make scenarios`
- **T2-AC-2** The same scenarios pass unchanged on a clean migrated PostgreSQL.
  Verified by: make target `make scenarios-db`
- **T2-AC-3** No N+1: SQL per list or aggregate request is equal for 1 and 50 rows, within budget.
  Verified by: test `T2-AC-3` (`make test-db`)
- **T2-AC-4** Under concurrency no movement on an archived account, no archive with a balance; the
  database rejects amount <= 0, a self-transfer, a second budget per category and month.
  Verified by: test `T2-AC-4` (`make test-db`)
- **T2-AC-5** Repeated POST, same key and body: first response, one record, also in parallel; other
  body: 422.
  Verified by: test `T2-AC-5` (`make test-db`)
- **T2-AC-6** Database stopped: 503 with `Retry-After` within the timeout, `/health/ready` fails;
  restored, success without restart.
  Verified by: make target `make failure-demo`
- **T2-AC-7** `STORAGE` defaults to postgres, memory in production fails at start; `/version`
  returns the commit sha.
  Verified by: test `T2-AC-7`
- **T2-AC-8** B7-B9 have 0 violations; each fires on a deliberate violation.
  Verified by: make targets `make deps` and `make deps-demo`
