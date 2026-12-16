# Task #4 - CI/CD and deployment

## What and why

The checks of tasks [1](../%231/spec.md)-[3](../%233/spec.md) run only when a developer runs them, and
nothing is deployed. Task #4 makes CI block a merge that fails them, and puts every commit of `main`
on a staging server reachable from the internet.

## CI checks

Each job calls the make target of [checks.md](../../standards/checks.md), so CI and a developer run
the same command.

| Check                             | Job            | Make target         | Trigger                | Required to merge |
| --------------------------------- | -------------- | ------------------- | ---------------------- | ----------------- |
| Conventional commits and PR title | `commits`      | `make commits`      | PR                     | yes               |
| Formatting and lint               | `lint`         | `make lint`         | PR, push to `main`     | yes               |
| Types                             | `typecheck`    | `make typecheck`    | PR, push to `main`     | yes               |
| Module boundaries, unused code    | `architecture` | `make deps knip`    | PR, push to `main`     | yes               |
| Tests without Docker, coverage    | `coverage`     | `make coverage`     | PR, push to `main`     | yes               |
| Integration and E2E               | `integration`  | `make test-int e2e` | PR, push to `main`     | yes               |
| Build                             | `build`        | `make build`        | PR, push to `main`     | yes               |
| Docker image                      | `image`        | `make image`        | PR, push to `main`     | yes               |
| Mutation testing                  | `mutation`     | `make mutation`     | push to `main`, manual | no                |

Mutation testing runs in its own workflow and blocks neither a PR nor a deploy: a full run takes
minutes, and its score is already defended in [task #3](../%233/report.md).

Decision: CI and branch protection

## Merge policy

- `main` changes only through a pull request.
- The required checks are the jobs marked yes above, by name, on a branch up to date with `main`.
- No force push and no deletion of `main`.
- A PR is merged with a merge commit (DoD-13 of [definition-of-done.md](../../standards/definition-of-done.md)).
- Nobody bypasses these rules, the owner included. No approval is required: there is one developer.
- The rules are a ruleset kept in the repository. GitHub Free enforces no ruleset on a private
  repository, so the repository is public or its owner has GitHub Pro.

## Continuous deployment

A push to `main` with a green CI runs, without a manual step:

1. Build the image, tagged with the commit sha, and push it to the registry.
2. Apply the database migrations.
3. Deploy that image.
4. Smoke test: `/health` answers 200 and `/version` returns the sha of the commit.

The target is a staging platform with a public HTTPS URL and a managed PostgreSQL 17.

| Value                                                       | Lives in                                    |
| ----------------------------------------------------------- | ------------------------------------------- |
| `DATABASE_URL`, `JWT_SECRET`, `SEED_EMAIL`, `SEED_PASSWORD` | environment of the platform                 |
| deploy token                                                | GitHub environment `staging`, as a secret   |
| staging URL                                                 | GitHub environment `staging`, as a variable |

The owner of the repository sets them all; none is in the repository or in the image.

A failed deploy or smoke test makes the run red, and staging keeps or gets back the previous
version. The database is not rolled back, so a migration must work with that version too.

Decision: staging platform

## Out of scope

New API behaviour; load testing and profiling (#5); a production environment: only staging.
