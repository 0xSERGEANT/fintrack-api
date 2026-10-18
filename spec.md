# fintrack-api specification

Sections follow the [spec format](standards/spec-format.md).

<a id="task-1"></a>

## Task #1 - Foundation and application structure

### What and why

A single-user personal finance API: accounts, categories, income and expenses, transfers, monthly
budgets and statements. Task #1 fixes modules, data and data flows, so later tasks add behaviour
without reshaping the code.

### Modules and interaction

Framework: NestJS on Fastify ([ADR 0001](adr/0001-nestjs-on-fastify.md)).

| Module       | Responsibility                                                    |
| ------------ | ----------------------------------------------------------------- |
| auth         | Sign-in; issues and verifies JWT access tokens.                   |
| users        | The single user and its argon2 password hash.                     |
| accounts     | Accounts (name, currency, archived) and their balances.           |
| categories   | Income and expense categories.                                    |
| transactions | Records income and expenses on one account.                       |
| transfers    | Moves money between two own accounts.                             |
| budgets      | Monthly limits per expense category against spending.             |
| statements   | Account statement for a period.                                   |
| common       | Shared kernel: Money, domain errors, problem+json, configuration. |
| health       | Liveness at `/health`.                                            |

A domain module ([ADR 0002](adr/0002-modules-with-ports.md)) is `src/modules/<name>/` with `domain/` (pure rules), `ports/` (storage
interfaces), `<name>.service.ts`, `http/` and `index.ts` (public entry). Ports let task #2 add a
database and task #5 extract a module into a library. Reader ports (`ports/*.reader.ts`) only
query and are implemented by storage, not by other modules.

Boundary rules, enforced by dependency-cruiser ([ADR 0003](adr/0003-module-boundary-enforcement.md)):

- **B1** A module imports another module only through its `index.ts`.
- **B2** `domain/` does not depend on NestJS.
- **B3** `budgets` and `statements` only read: they import no domain module; foreign data comes
  through their reader ports.
- **B4** Only `transfers` changes two accounts; no domain module, `transactions` included, imports it.
- **B5** `common` imports no domain module; there are no import cycles.

```mermaid
graph LR
    auth --> users
    transactions --> accounts
    transactions --> categories
    transfers --> accounts
    accounts -. reader port .-> transactions
    accounts -. reader port .-> transfers
    budgets -. reader port .-> transactions
    budgets -. reader port .-> categories
    statements -. reader port .-> accounts
    statements -. reader port .-> transactions
    statements -. reader port .-> transfers
```

Solid: import; dashed: read through the reader's port. Every module may import `common`.

### Data and relations

```mermaid
erDiagram
    User ||--o{ Account : owns
    User ||--o{ Category : owns
    Account ||--o{ Transaction : has
    Category ||--o{ Transaction : classifies
    Category ||--o{ Budget : limits
    Account ||--o{ Transfer : "source of"
    Account ||--o{ Transfer : "target of"
    User {
        uuid id PK
        string email
        string passwordHash
    }
    Account {
        uuid id PK
        uuid userId FK
        string name
        string currency
        datetime archivedAt
    }
    Category {
        uuid id PK
        uuid userId FK
        string name
        string kind
    }
    Transaction {
        uuid id PK
        uuid accountId FK
        uuid categoryId FK
        bigint amountMinor
        datetime occurredAt
    }
    Transfer {
        uuid id PK
        uuid fromAccountId FK
        uuid toAccountId FK
        bigint amountMinor
        datetime occurredAt
    }
    Budget {
        uuid id PK
        uuid categoryId FK
        string month
        bigint limitMinor
    }
```

Money: integer minor units in `bigint` ([ADR 0004](adr/0004-money-representation.md)). Transfers
are their own entity; balances derive from movements ([ADR 0005](adr/0005-transfer-and-balance-model.md)).

Invariants:

- Amounts are in the account currency (ISO 4217) and > 0.
- A transaction takes its kind from its category and its currency from its account.
- A transfer joins two different own accounts in one currency.
- A budget is for an expense category; one per category and month (`YYYY-MM`).
- An archived account takes no new movements; its history stays.

### Data updates by scenario

1. **Expense.** Check the account is active and the category is an expense; insert a transaction.
   Atomic: one insert.
2. **Transfer.** Check both accounts are active, different, one currency; insert a transfer.
   Atomic: one insert changes both derived balances.
3. **Monthly budget.** Spending sums the category's expenses with `occurredAt` in
   `[month start, next month start)` UTC; transfers are not expenses. Read-only.
4. **Statement.** Opening = movements before the period; list the period's movements; closing =
   opening + movements = balance at the period end. Atomic: one consistent read.
5. **Archiving an account.** Check the balance is zero; set `archivedAt`. Atomic: check and update
   in one transaction.

### Out of scope

Database, Docker, CI, `/version`, integration tests, domain endpoint behaviour (they answer 501),
multiple users, currency conversion.

### Acceptance criteria

- **T1-AC-1** `make verify` passes on a clean clone after `make setup`.
  Verified by: make target `make verify`
- **T1-AC-2** Hooks reject a commit with a formatting or ESLint violation and a non-Conventional
  message; pre-push rejects a push whose smoke test or build fails.
  Verified by: make target `make hooks-demo`
- **T1-AC-3** dependency-cruiser checks rules B1-B5 with 0 violations, and each rule fails on a
  deliberate violation.
  Verified by: make targets `make deps` and `make deps-demo`
- **T1-AC-4** Every module of the spec exists with `index.ts` and `ports/`; no other module exists.
  Verified by: test `T1-AC-4`
- **T1-AC-5** The app starts only with a valid config; `/health` answers 200; domain endpoints
  answer 501 as `application/problem+json`; OpenAPI is served at `/docs`.
  Verified by: test `T1-AC-5`
- **T1-AC-6** Money operations lose no precision.
  Verified by: test `T1-AC-6`
