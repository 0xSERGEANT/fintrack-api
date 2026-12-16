# Task #4 - CI/CD and deployment

## What and why

The checks of tasks [1](../%231/spec.md)-[3](../%233/spec.md) run only by hand and nothing is
deployed. Task #4 blocks a merge that fails them and puts every commit of `main` on staging.

## CI checks

Each job calls a make target, so CI and a developer run the same command.

| Check                             | Job            | Make target         | Trigger                | Required |
| --------------------------------- | -------------- | ------------------- | ---------------------- | -------- |
| Conventional commits and PR title | `commits`      | `make commits`      | PR                     | yes      |
| Formatting and lint               | `lint`         | `make lint`         | PR, push to `main`     | yes      |
| Types                             | `typecheck`    | `make typecheck`    | PR, push to `main`     | yes      |
| Boundaries, unused code           | `architecture` | `make deps knip`    | PR, push to `main`     | yes      |
| Tests without Docker, coverage    | `coverage`     | `make coverage`     | PR, push to `main`     | yes      |
| Integration and E2E               | `integration`  | `make test-int e2e` | PR, push to `main`     | yes      |
| Build                             | `build`        | `make build`        | PR, push to `main`     | yes      |
| Docker image                      | `image`        | `make image`        | PR, push to `main`     | yes      |
| Mutation testing                  | `mutation`     | `make mutation`     | push to `main`, manual | no       |

Mutation testing takes minutes, so it has its own workflow and blocks nothing.

[ADR 0013](../../adr/0013-ci-and-branch-protection.md): GitHub Actions and a ruleset.

## Merge policy

`main` changes only through a pull request with every required job green on a branch up to date with
`main`, merged with a merge commit. No force push, no deletion, no bypass, no approval (one
developer). The repository must be public or on GitHub Pro.

## Continuous deployment

After a green CI of a push to `main`: build the image tagged with the sha, apply migrations, deploy,
then check that `/health` is 200 and `/version` returns the sha.

| Value                                       | Lives in                                               |
| ------------------------------------------- | ------------------------------------------------------ |
| `JWT_SECRET`, `SEED_EMAIL`, `SEED_PASSWORD` | the platform                                           |
| `DATABASE_URL`                              | the platform and GitHub environment `staging` (secret) |
| deploy hook                                 | GitHub environment `staging` (secret)                  |
| staging URL                                 | GitHub environment `staging` (variable)                |

A failed deploy or smoke test makes the run red and leaves the previous version. The database is not
rolled back, so a migration must suit that version too.

[ADR 0014](../../adr/0014-staging-platform.md): Render and Neon.

## Out of scope

New API behaviour; load testing and profiling (#5); a production environment.

## Acceptance criteria

- **T4-AC-1** CI runs every check above as its own job on its triggers; `make ci` runs the required
  ones locally.
  Verified by: make target `make ci`
- **T4-AC-2** A PR without green required checks cannot be merged and a direct push to `main` is
  refused; the report holds the ruleset and both refusals.
  Verified by: make targets `make protect` and `make ci-demo`
- **T4-AC-3** CI fails on a deliberate break of formatting, lint, types, a test, the build and the
  commit convention; the report links the red runs.
  Verified by: make target `make ci-demo`
- **T4-AC-4** A push to `main` deploys to staging without a manual step; `/health` answers 200 from
  the internet.
  Verified by: make target `make staging-check`
- **T4-AC-5** `/version` of staging returns the sha of the deployed commit, the one of the deploy
  run.
  Verified by: make target `make staging-check`
- **T4-AC-6** The image runs as a non-root user, holds no devDependencies or secrets, and starts
  with a production configuration.
  Verified by: make target `make image`
- **T4-AC-7** A failed smoke test makes the run red and does not leave the broken version on
  staging.
  Verified by: test `T4-AC-7` (`make test`)
