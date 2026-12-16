# Task #4 - CI/CD and deployment

## What and why

The checks of tasks [1](../%231/spec.md)-[3](../%233/spec.md) block a merge, and every commit of
`main` goes to staging.

## CI checks

Each job calls a make target and runs on a PR and a push to `main`; `commits` on a PR only. All
block a merge.

| Job            | Make target         | Checks                            |
| -------------- | ------------------- | --------------------------------- |
| `commits`      | `make commits`      | Conventional commits and PR title |
| `lint`         | `make lint`         | formatting, lint                  |
| `typecheck`    | `make typecheck`    | types                             |
| `architecture` | `make deps knip`    | boundaries, unused code           |
| `coverage`     | `make coverage`     | tests without Docker              |
| `integration`  | `make test-int e2e` | integration, E2E                  |
| `build`        | `make build`        | build                             |
| `image`        | `make image`        | the Docker image                  |

`make mutation` runs on a push to `main` and by hand, and blocks nothing.
[ADR 0013](../../adr/0013-ci-and-branch-protection.md): GitHub Actions and a ruleset.

## Merge policy

`main` changes only through a PR with every job green on an up-to-date branch, by a merge commit. No
force push, deletion, bypass or approval. The repository is public.

## Continuous deployment

After a green CI of a push to `main`: push the image that `image` checked, once per sha; deploy it by
digest through the platform API; it migrates at its start
([ADR 0016](../../adr/0016-migrations-at-container-start.md)). A release counts when the platform
reports that deploy live, `/health` is 200 and `/version` is the sha. A failure leaves or restores
the previous version; the database is not rolled back: migrations must suit it.

Only the platform holds `DATABASE_URL`, `JWT_*` and `SEED_*`. The GitHub environment `staging`, open
to `main` only, holds the platform API key, the service ID and the staging URL.
[ADR 0014](../../adr/0014-staging-platform.md): Render and Neon.

## Out of scope

New API behaviour; load testing; production.

## Acceptance criteria

- **T4-AC-1** CI runs every check above as its own job on its triggers; `make ci` runs the required
  ones locally.
  Verified by: make target `make ci`
- **T4-AC-2-rev2** ~~A PR without green required checks cannot be merged and a direct push to `main`
  is refused; the report holds the ruleset and both refusals.~~ The same, and the report fails when
  any rule parameter of the live ruleset differs from the repository's file or another ruleset covers
  `main` ([audit](../%234/audit.md), T4-AI-CUT-2).
  Verified by: make targets `make protect` and `make ci-demo`
- **T4-AC-3-rev2** ~~CI fails on a deliberate break of formatting, lint, types, a test, the build and
  the commit convention; the report links the red runs.~~ The PR title and every commit except a
  merge commit are Conventional, and `make ci-demo` breaks every required check: its job turns red
  and no unrelated one ([audit](../%234/audit.md), T4-CI-1, T4-AI-CUT-3).
  Verified by: make target `make ci-demo`
- **T4-AC-4** A push to `main` deploys to staging without a manual step; `/health` answers 200 from
  the internet.
  Verified by: make target `make staging-check`
- **T4-AC-5** `/version` of staging returns the sha of the deployed commit, the one of the deploy
  run.
  Verified by: make target `make staging-check`
- **T4-AC-6-rev2** ~~The image runs as a non-root user, holds no devDependencies or secrets, and
  starts with a production configuration.~~ The same, where "no secrets" means a secret scanner
  finds nothing in any layer, the history or the environment of the image
  ([audit](../%234/audit.md), T4-AI-CUT-1).
  Verified by: make target `make image`
- **T4-AC-7-rev2** ~~A failed smoke test makes the run red and does not leave the broken version on
  staging.~~ A failed release makes the run red and leaves staging on the previous version, as the
  platform's deploy status and `/version` show; a rollback that was not observed is reported as
  unproven ([audit](../%234/audit.md), T4-CD-1).
  Verified by: test `T4-AC-7` (`make test`)
- **T4-AC-8** The image migrates before it listens, or stops; migrations change structure only,
  indexes are built apart.
  Verified by: make target `make image` and test `T4-AC-8` (`make test`)
