# Task #2 - Working application: prototype to database

## What and why

Task #2 makes the 501 endpoints of [task 1](../%231/spec.md) work on static data, then on
PostgreSQL. Writes stay consistent; an outage gives 503.

## Scenarios

| ID  | Request                           | Success                         | Errors                                      |
| --- | --------------------------------- | ------------------------------- | ------------------------------------------- |
| S1  | POST /auth/login                  | 200 token                       | 400, 401                                    |
| S2  | GET /users/me                     | 200 user                        | 401                                         |
| S3  | GET, POST /accounts               | 200 with balances; 201          | 400                                         |
| S4  | POST /accounts/:id/archive        | 204                             | 404, 409 balance                            |
| S5  | GET, POST /categories             | 200; 201                        | 400                                         |
| S6  | GET, POST /transactions           | 200 page; 201                   | 400, 404, 409 archived, 422                 |
| S7  | GET, POST /transfers              | 200 page; 201                   | 400 same account or currency, 404, 409, 422 |
| S8  | PUT /budgets, GET /budgets/:month | 200 limit, spent, remaining     | 400, 404, 409 income category               |
| S9  | GET /statements                   | 200 opening, movements, closing | 400 from after to, 404                      |

Not 501 any more: this replaces that part of T1-AC-5.

## Decisions and errors

- One seeded user; public: `/auth/login`, `/health`, `/docs`, `/version`; the rest needs JWT.
- Balance may be negative; archiving needs zero, repeated gives 204.
- Lists: `limit`, `cursor`. Money: strings ([ADR 0004](../../adr/0004-money-representation.md)).

| Status | problem+json when                              |
| ------ | ---------------------------------------------- |
| 400    | Validation.                                    |
| 401    | Bad token; wrong email or password alike.      |
| 404    | Unknown or foreign ID.                         |
| 409    | State conflict; key reused while first runs.   |
| 422    | Same key, another body.                        |
| 429    | Throttled.                                     |
| 503    | Source down, retries exhausted; `Retry-After`. |
| 500    | Other, no details.                             |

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

Database holds: amount > 0, distinct transfer accounts, one budget per month, keys. Transaction code
holds: active accounts, one currency, expense category, zero balance.

| Scenario        | SQL                               | Count | Transaction |
| --------------- | --------------------------------- | ----- | ----------- |
| S1, S2          | user                              | 1     | no          |
| S3, S5-S7 lists | select, balances by aggregate     | 1     | no          |
| S3, S5 create   | insert                            | 1     | yes         |
| S4              | select, balance aggregate, update | 3     | yes         |
| S6, S7 create   | key, parents, insert, key         | 4     | yes         |
| S8              | category, upsert; one join        | 2; 1  | yes; no     |
| S9              | account, opening, movements       | 3     | snapshot    |

Counts stay constant as rows grow.

Write consistency: [ADR 0010](../../adr/0010-write-consistency.md).

- One SERIALIZABLE transaction per write, checks inside.
- Retry only serialization failure and deadlock: 3 attempts, 50 ms times attempt, then 503.
- `Idempotency-Key` (S6, S7 POST): key, body hash and response stored in the write transaction;
  UNIQUE stops duplicates; a parallel duplicate gets the first response or 409.
- Timeouts: connect 2 s, statement 5 s, pool 10. Database down: 503, `Retry-After: 5`, in 3 s.
- `/health` is liveness; `/health/ready` runs `SELECT 1`; the pool reconnects.
- No SQL, stack or `DATABASE_URL` in responses or logs.

## Adapters and boundaries

| Module  | Responsibility                                     |
| ------- | -------------------------------------------------- |
| storage | Memory database, Prisma client, TransactionRunner. |

- Per module: `adapters/memory/`, `adapters/postgres/`; memory shares `storage` (B3).
- `STORAGE=memory|postgres`, default postgres; memory in production fails at start.
- **B7** The ORM only in `adapters/postgres/` and `storage/`.
- **B8** `adapters/` only imported by its `<name>.module.ts`.
- **B9** `adapters/` and `storage/` import no domain module.

## Out of scope

CI, Dockerfile (#4); Testcontainers, coverage, mutation, property tests (#3); load, profiling,
caching (#5); new modules, currencies.
