# fintrack-api

fintrack-api is a single-user personal finance REST API built with NestJS and Fastify. It manages
accounts, categories, income and expense transactions, transfers between the user's own accounts,
monthly per-category budgets and period statements, and it is developed spec-first: the specification
and acceptance criteria come before the code, and the code is then verified against the specification.

## Quick start

```bash
cp .env.example .env
make setup
make db-up db-migrate db-indexes
make dev
```

`make db-up` needs Docker; it starts PostgreSQL 17, and `make db-migrate` creates its tables. Data
lives in PostgreSQL (`STORAGE=postgres`, the default, with `DATABASE_URL` of
[.env.example](.env.example)). To try the API without Docker, run `STORAGE=memory make dev`: the data
is then lost on restart, and memory storage is refused when `NODE_ENV` is `production`.

The API listens on <http://localhost:3000>: `/health` answers 200, `/version` returns the commit sha
the build was made from, and the OpenAPI reference is at <http://localhost:3000/docs> (JSON at
`/docs-json`). Sign in with `POST /auth/login` as the seeded user (`SEED_EMAIL` and `SEED_PASSWORD`
of [.env.example](.env.example)); every other route needs the access token as a Bearer header.

## Development

Prerequisites:

- Node.js 24 or newer.
- pnpm, pinned in `package.json` (`packageManager`); enable it with `corepack enable pnpm`.
- GNU Make and Bash. On Windows, run `make` from Git Bash.
- Docker, running: `make test-int` and `make e2e` start their own PostgreSQL in a container
  ([ADR 0011](adr/0011-database-of-integration-tests.md)), with no `make db-up` before them.

Configuration comes from environment variables, validated at startup; defaults suit local
development. To change them, copy [.env.example](.env.example) to `.env`.

`make setup` also installs the git hooks (Husky): pre-commit checks formatting, ESLint, shell
scripts and Markdown links of staged files, commit-msg enforces Conventional Commits, and pre-push runs
`make prepush`.

Every check, the tool behind it and where it runs is listed in [standards/checks.md](standards/checks.md).

## Make targets

| Target               | Description                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `make help`          | Show available targets (the default)                                                                                 |
| `make setup`         | Install dependencies from the lockfile and the git hooks                                                             |
| `make dev`           | Start the API in watch mode with `NODE_ENV=development`                                                              |
| `make lint`          | Check formatting, ESLint, shell scripts and Markdown links                                                           |
| `make format`        | Format all files with Prettier                                                                                       |
| `make typecheck`     | Type-check the sources                                                                                               |
| `make deps`          | Check the module boundaries of the spec (dependency-cruiser)                                                         |
| `make knip`          | Find unused files, exports and dependencies                                                                          |
| `make test`          | Run the tests that need no Docker                                                                                    |
| `make test-int`      | Integration tests on a real PostgreSQL in a container: ports, transactions, HTTP server, scenarios (needs Docker)    |
| `make e2e`           | Build, start the application on a real PostgreSQL and run the journey to a statement and `/version` (needs Docker)   |
| `make mutation`      | Mutate the critical logic; fails below a score of 80 %; reports in `reports/mutation/`                               |
| `make coverage`      | All tests with the branch thresholds of task #3, and full unit coverage of `budgets`; reports in `reports/coverage/` |
| `make unit`          | Run the unit tests (domain logic, services over fake ports, errors, logging)                                         |
| `make smoke`         | Run the smoke tests (app starts, endpoints answer as specified)                                                      |
| `make scenarios`     | Run the scenarios S1-S9 on the in-memory storage, without a database                                                 |
| `make db-up`         | Start PostgreSQL in Docker and wait until it is healthy                                                              |
| `make db-down`       | Stop PostgreSQL; the data stays in the Docker volume                                                                 |
| `make db-migrate`    | Apply the migrations of `prisma/migrations` to the database of `DATABASE_URL`                                        |
| `make seed-load`     | Replace the data of `DATABASE_URL` with the load data set (`SEED_LOAD_RESET=yes` if not local)                       |
| `make load`          | Run the load scenarios against `TARGET=local` (default) or `staging`; results in `reports/load/` (needs Docker)      |
| `make profile`       | Profile the local application under MIX load; result in `reports/profile/` (needs Docker)                            |
| `make db-analyze`    | Query plans of the load scenarios in `reports/db-analyze.txt` (needs Docker)                                         |
| `make db-indexes`    | Build the indexes of `prisma/indexes.sql` in the database of `DATABASE_URL`, after `make db-migrate`                 |
| `make db-reset`      | Delete the local database and its volume, start it again and migrate it                                              |
| `make test-db`       | Same as `make test-int` (the name used by the criteria of task #2)                                                   |
| `make scenarios-db`  | Run the scenarios S1-S9 on PostgreSQL (the database must be up and migrated)                                         |
| `make verify-db`     | Start and migrate PostgreSQL, run the scenarios on it, then `make test-int`                                          |
| `make failure-demo`  | Stop and start the database under the running application: 503 and recovery; result in `reports/failure-demo.txt`    |
| `make build`         | Compile the sources to `dist/`                                                                                       |
| `make prepush`       | Type-check, smoke and unit tests, module boundaries, build (run by the pre-push hook)                                |
| `make verify`        | Run every check                                                                                                      |
| `make commits`       | Check the commit messages of `FROM..TO` (default `origin/main..HEAD`)                                                |
| `make ci`            | Run what CI requires of a pull request (needs Docker)                                                                |
| `make protect`       | Print the `gh` commands that apply the ruleset of `main`                                                             |
| `make image`         | Build the Docker image and check it (needs Docker)                                                                   |
| `make deploy`        | Put `IMAGE` on staging, prove the release, roll back on failure                                                      |
| `make ci-demo`       | Show on GitHub that CI and `main` refuse each violation (pushes demo branches, needs `gh`)                           |
| `make staging-check` | Read `/health` and `/version` of staging and its last deploy run (needs `gh`)                                        |
| `make hooks-demo`    | Show in a temporary clone that the git hooks block bad commits and pushes; result in `reports/hooks-demo.txt`        |
| `make deps-demo`     | Break each module boundary rule once and show the check fails; result in `reports/deps-demo.txt`                     |
| `make report T=N`    | Write `docs/#N/report.md` from fresh runs of every check                                                             |

## CI

GitHub Actions runs [ci.yml](.github/workflows/ci.yml) on every pull request and push to `main`:
one job per check, each calling a make target (`commits`, `lint`, `typecheck`, `architecture`,
`coverage`, `integration`, `build`, `image`). [mutation.yml](.github/workflows/mutation.yml) runs
`make mutation` after a push to `main`. To run the same checks locally, with Docker running:

```sh
make ci
```

`main` is protected by the ruleset [main.json](.github/rulesets/main.json): changes only through a
pull request with every CI job green, no force push and no bypass. `make protect` prints how to
apply it ([ADR 0013](adr/0013-ci-and-branch-protection.md)).

## Deployment

A push to `main` with green CI is deployed to staging, a Render web service with a Neon PostgreSQL,
and rolled back if it does not serve the new commit. Staging is
<https://fintrack-api-h9pk.onrender.com> (`/version` names the deployed commit; a free service
takes about a minute to wake). Values, one-time setup and rollback:
[docs/#4/staging.md](docs/%234/staging.md).

## Standards

- [Spec format](standards/spec-format.md): how `docs/#N/spec.md` and its acceptance criteria are written.
- [ADR template](standards/adr-template.md): MADR template and rules for architecture decisions.
- [Definition of Done](standards/definition-of-done.md): what makes a commit, a PR and a task done.
- [Checks](standards/checks.md): every automated check and where it runs.

## Architecture decisions

Decisions are recorded as ADRs in `adr/`, made from the [ADR template](standards/adr-template.md).

| ADR                                                    | Decision                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| [0001](adr/0001-nestjs-on-fastify.md)                  | NestJS on Fastify as the application framework                                  |
| [0002](adr/0002-modules-with-ports.md)                 | Domain modules with ports and a single public `index.ts`                        |
| [0003](adr/0003-module-boundary-enforcement.md)        | dependency-cruiser enforces the module boundaries of the spec                   |
| [0004](adr/0004-money-representation.md)               | Money as integer minor units in `bigint`                                        |
| [0005](adr/0005-transfer-and-balance-model.md)         | Transfer as its own entity; balances derived from movements                     |
| [0006](adr/0006-es-modules.md)                         | Native ES modules                                                               |
| [0007](adr/0007-vitest-test-runner.md)                 | Vitest as the test runner, instead of Jest from the course stack                |
| [0008](adr/0008-nestjs-zod-on-nestjs-12.md)            | nestjs-zod on NestJS 12 through an explicit peer override                       |
| [0009](adr/0009-postgresql-and-prisma.md)              | PostgreSQL 17 and Prisma as the database and ORM                                |
| [0010](adr/0010-write-consistency.md)                  | SERIALIZABLE transactions with retry, Idempotency-Key in the same transaction   |
| [0011](adr/0011-database-of-integration-tests.md)      | A PostgreSQL container per test run (Testcontainers)                            |
| [0012](adr/0012-scope-of-mutation-testing.md)          | Mutation testing of the critical logic, killed by unit and property tests       |
| [0013](adr/0013-ci-and-branch-protection.md)           | GitHub Actions and a ruleset on main                                            |
| [0014](adr/0014-staging-platform.md)                   | Staging on Render, database on Neon                                             |
| [0015](adr/0015-accounts-library-boundary-and-di.md)   | Accounts as a library without a framework, its ports through a factory          |
| [0016](adr/0016-stored-account-balance.md)             | A stored balance per account, kept by triggers                                  |
| [0017](adr/0017-request-context-and-dependencies.md)   | DI for resources, AsyncLocalStorage for the request ID, the user as an argument |
| [0018](adr/0018-migrations-at-container-start.md)      | Migrations at container start, indexes built apart                              |
| [0019](adr/0019-writes-without-avoidable-conflicts.md) | Idempotency-Key looked up before the transaction, writes on one account in turn |

## Tasks

| Task                                            | Spec                                 | Report                                   | Audit                                  | Defense                                    |
| ----------------------------------------------- | ------------------------------------ | ---------------------------------------- | -------------------------------------- | ------------------------------------------ |
| #1 - Foundation and application structure       | [docs/#1/spec.md](docs/%231/spec.md) | [docs/#1/report.md](docs/%231/report.md) | [docs/#1/audit.md](docs/%231/audit.md) | [docs/#1/DEFENSE.md](docs/%231/DEFENSE.md) |
| #2 - Working application: prototype to database | [docs/#2/spec.md](docs/%232/spec.md) | [docs/#2/report.md](docs/%232/report.md) | [docs/#2/audit.md](docs/%232/audit.md) | [docs/#2/DEFENSE.md](docs/%232/DEFENSE.md) |
| #3 - Testing                                    | [docs/#3/spec.md](docs/%233/spec.md) | [docs/#3/report.md](docs/%233/report.md) | [docs/#3/audit.md](docs/%233/audit.md) | [docs/#3/DEFENSE.md](docs/%233/DEFENSE.md) |
| #4 - CI/CD and deployment                       | [docs/#4/spec.md](docs/%234/spec.md) | [docs/#4/report.md](docs/%234/report.md) | [docs/#4/audit.md](docs/%234/audit.md) | [docs/#4/DEFENSE.md](docs/%234/DEFENSE.md) |
| #5 - Performance and a library                  | [docs/#5/spec.md](docs/%235/spec.md) | [docs/#5/report.md](docs/%235/report.md) | [docs/#5/audit.md](docs/%235/audit.md) | [docs/#5/DEFENSE.md](docs/%235/DEFENSE.md) |
