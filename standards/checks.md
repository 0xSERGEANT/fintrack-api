# Checks

Every automated check in the repository, where it runs and how to run it locally. Git hooks are
installed by `make setup` (Husky); pre-commit checks only the staged files.

| Check                              | Tool                                                                                                                                         | Where it runs                         | Make target       |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------- |
| Formatting                         | Prettier                                                                                                                                     | pre-commit, `make verify`             | `make lint`       |
| Code lint                          | ESLint 9, typescript-eslint strict-type-checked + stylistic-type-checked, `--max-warnings=0`                                                 | pre-commit, `make verify`             | `make lint`       |
| Shell scripts                      | ShellCheck 0.11.0 via the `shellcheck` npm wrapper (binary downloaded on first run), all severities; `scripts/*.sh` and Husky hooks          | pre-commit, `make verify`             | `make lint`       |
| Markdown links                     | remark-validate-links (+ HTML anchors), `--frail`; `ai/` excluded                                                                            | pre-commit, `make verify`             | `make lint`       |
| ADR structure                      | `scripts/remark-adr-lint.mjs` (remark plugin): ADR-1, ADR-2, ADR-3, ADR-5 of the [ADR template](adr-template.md); tested by `tests/tooling`  | pre-commit, `make verify`             | `make lint`       |
| Spec structure                     | `scripts/remark-spec-lint.mjs` (remark plugin): SF-1, SF-2, SF-3, SF-5, SF-7 of the [spec format](spec-format.md); tested by `tests/tooling` | pre-commit, `make verify`             | `make lint`       |
| Commit message                     | commitlint, `@commitlint/config-conventional`                                                                                                | commit-msg                            | `make hooks-demo` |
| Type safety                        | `tsc --noEmit` (strict)                                                                                                                      | pre-push, `make verify`               | `make typecheck`  |
| Smoke tests                        | Vitest, `tests/smoke`: config, `/health`, `/docs`, `/docs-json`, 501 and 400 problem+json, security headers (T1-AC-5)                        | pre-push, `make verify` (`make test`) | `make smoke`      |
| Unit tests                         | Vitest + fast-check, `tests/unit`: Money bounds, currencies, exact arithmetic and serialization (T1-AC-6); log redaction                     | pre-push, `make verify` (`make test`) | `make unit`       |
| Build                              | Nest CLI (`tsc` to `dist/`)                                                                                                                  | pre-push, `make verify`               | `make build`      |
| Hooks block bad commits and pushes | `scripts/hooks-demo.sh`, temporary clone, report in `reports/hooks-demo.txt`                                                                 | on demand                             | `make hooks-demo` |
