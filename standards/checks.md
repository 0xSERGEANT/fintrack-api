# Checks

Every automated check in the repository, where it runs and how to run it locally.

| Check          | Tool                                                                                         | Where it runs                   | Make target      |
| -------------- | -------------------------------------------------------------------------------------------- | ------------------------------- | ---------------- |
| Formatting     | Prettier                                                                                     | `make verify`                   | `make lint`      |
| Code lint      | ESLint 9, typescript-eslint strict-type-checked + stylistic-type-checked, `--max-warnings=0` | `make verify`                   | `make lint`      |
| Markdown links | remark-validate-links (+ HTML anchors), `--frail`; `ai/` excluded                            | `make verify`                   | `make lint`      |
| Type safety    | `tsc --noEmit` (strict)                                                                      | `make verify`                   | `make typecheck` |
| Smoke test     | Jest + @swc/jest, `tests/smoke` (Fastify inject)                                             | `make verify` (via `make test`) | `make smoke`     |
| Build          | Nest CLI (`tsc` to `dist/`)                                                                  | `make verify`                   | `make build`     |
