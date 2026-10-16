# Checks

Every automated check in the repository, where it runs and how to run it locally.

| Check       | Tool                         | Where it runs | Make target      |
| ----------- | ---------------------------- | ------------- | ---------------- |
| Type safety | `tsc --noEmit` (strict)      | `make verify` | `make typecheck` |
| Build       | Nest CLI (`tsc` to `dist/`)  | `make verify` | `make build`     |
