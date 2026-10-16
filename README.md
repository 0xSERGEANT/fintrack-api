# fintrack-api

fintrack-api is a single-user personal finance REST API built with NestJS and Fastify. It manages
accounts, categories, income and expense transactions, transfers between the user's own accounts,
monthly per-category budgets and period statements, and it is developed spec-first: the specification
and acceptance criteria come before the code, and the code is then verified against the specification.

## Development

Prerequisites:

- Node.js 24 or newer.
- pnpm, pinned in `package.json` (`packageManager`); enable it with `corepack enable pnpm`.
- GNU Make and Bash. On Windows, run `make` from Git Bash.

Every check, the tool behind it and where it runs is listed in [standards/checks.md](standards/checks.md).

## Make targets

| Target           | Description                                            |
| ---------------- | ------------------------------------------------------ |
| `make help`      | Show available targets (the default)                   |
| `make setup`     | Install dependencies from the lockfile                 |
| `make dev`       | Start the API in watch mode                            |
| `make lint`      | Check formatting, ESLint and Markdown links            |
| `make format`    | Format all files with Prettier                         |
| `make typecheck` | Type-check the sources                                 |
| `make test`      | Run all tests                                          |
| `make smoke`     | Run the smoke test (app starts, `/health` returns 200) |
| `make build`     | Compile the sources to `dist/`                         |
| `make verify`    | Run every check                                        |
