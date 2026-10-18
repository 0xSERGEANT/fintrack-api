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
| auth         | Signs the user in; issues and verifies JWT access tokens.         |
| users        | Owns the single user and the argon2 password hash.                |
| accounts     | Owns accounts (name, currency, archived) and reports balances.    |
| categories   | Owns income and expense categories.                               |
| transactions | Records income and expenses on one account.                       |
| transfers    | Moves money between two own accounts.                             |
| budgets      | Owns monthly limits per expense category and compares spending.   |
| statements   | Builds an account statement for a period.                         |
| common       | Shared kernel: Money, domain errors, problem+json, configuration. |
| health       | Reports liveness at `/health`.                                    |

A domain module ([ADR 0002](adr/0002-modules-with-ports.md)) is `src/modules/<name>/` with `domain/` (pure rules), `ports/` (storage
interfaces), `<name>.service.ts`, `http/` and `index.ts` (public entry). Ports let task #2 add a
database and task #5 extract a module into a library. A reader port (`ports/*.reader.ts`) has query
methods only and is implemented by storage, not by another module.

Boundary rules, enforced automatically:

- **B1** A module imports another module only through its `index.ts`.
- **B2** `domain/` does not depend on NestJS.
- **B3** `budgets` and `statements` only read: they import no domain module and read foreign data
  through their own reader ports.
- **B4** Only `transfers` changes two accounts; no domain module, `transactions` included, imports it.
- **B5** `common` imports no domain module; there are no import cycles.

dependency-cruiser enforces these rules ([ADR 0003](adr/0003-module-boundary-enforcement.md)).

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

Solid: import. Dashed: read through the reader's own port. Every module may import `common`.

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

Money is an integer number of minor units held as `bigint`
([ADR 0004](adr/0004-money-representation.md)). A transfer is its own entity, and balances are
derived from movements, not stored ([ADR 0005](adr/0005-transfer-and-balance-model.md)).

Invariants:

- Amounts are integer minor units of the account currency (ISO 4217), > 0.
- A transaction takes its kind from its category and its currency from its account.
- A transfer joins two different own accounts in one currency.
- A budget is for an expense category; one per category and month (`YYYY-MM`).
- An archived account takes no new movements; its history stays.

### Data updates by scenario

1. **Expense.** Check the account is active and the category is an expense; insert a transaction.
   Atomic: one insert.
2. **Transfer.** Check both accounts are active, different, one currency; insert a transfer.
   Atomic: one insert changes both balances, as balances derive from it.
3. **Monthly budget.** Spending sums the category's expenses with `occurredAt` in
   `[month start, next month start)` UTC; transfers are not expenses. Read-only.
4. **Statement.** Opening = movements before the period; list the period's movements; closing =
   opening + movements = balance at the period end. Atomic: one consistent read.
5. **Archiving an account.** Check the balance is zero; set `archivedAt`. Atomic: check and update
   in one transaction, so no movement slips in between.

### Out of scope

Database, Prisma, Docker, CI, `/version`, integration tests, endpoint behaviour (domain endpoints
answer 501), multiple users, currency conversion.
