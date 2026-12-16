---
status: accepted
date: 2026-12-16
---

# 0014 Staging platform

## Context and Problem Statement

Every commit of `main` must run on a public HTTPS URL with a managed PostgreSQL 17
([spec, Continuous deployment](../docs/%234/spec.md)). The facts below were read in the vendors'
documentation on 2026-12-16.

## Decision Drivers

- Deploys a given Docker image from GitHub Actions.
- Managed PostgreSQL 17.
- HTTPS without setup.
- A place for migrations before the new version gets traffic.
- The previous version survives a failed deploy.
- Free for a student project, and the cold start that costs.

## Considered Options

1. Render and Neon - a Render web service for the application, Neon for the database.
2. Fly.io - Machines with Managed Postgres.
3. Railway - application and PostgreSQL in one project.
4. VPS - an own server with Docker Compose and Caddy.

## Decision Outcome

Chosen option: "Render and Neon", because it is free without a time limit on the database, its
[API](https://api-docs.render.com/reference/create-deploy) takes an image by digest and reports the
status of that very deploy, and a
[new version that fails its health check](https://render.com/docs/health-checks) gets no traffic.
Neon offers [PostgreSQL 17](https://neon.com/docs/postgresql/postgres-version-policy).

## Consequences

- Good, because HTTPS and the health gate need no code.
- Bad, because a [free web service](https://render.com/docs/free) sleeps after 15 idle minutes and
  takes about a minute to wake, so the smoke test must retry.
- Bad, because the [pre-deploy command](https://render.com/docs/deploys) is for paid services:
  migrations run in the deploy workflow, so `DATABASE_URL` is also a GitHub secret.
- Bad, because there are two vendors, and the Neon database also sleeps after 5 idle minutes
  ([plans](https://neon.com/docs/introduction/plans)).
- Bad, because an [API key](https://render.com/docs/api-keys) is one more secret; it is limited to
  one workspace and needs the right to run deploys.
- Bad, because a free service rolls back only to its
  [two latest deploys](https://render.com/docs/rollbacks); the workflow rolls back to the deploy
  that was live, which is one of them.

Pros and cons of the rejected options:

- Fly.io: good, because `fly.toml` has a release command and Managed Postgres costs from 4 USD a
  month ([pricing](https://docs.fly.io/about/pricing)); bad, because it is not free beyond a trial
  or a card with a usage limit ([free plan](https://docs.fly.io/about/free-trial)).
- Railway: good, because one vendor has both and a
  [pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command); bad, because the
  free plan is 5 USD of usage a month shared by application and database
  ([plans](https://docs.railway.com/pricing/plans)), so staging can stop mid-month.
- VPS: good, because nothing sleeps and all is under control; bad, because it costs money every
  month, PostgreSQL is not managed, and patching and backups are mine.

## Confirmation

`make staging-check` reads `/health` and `/version` of staging (T4-AC-4, T4-AC-5); the tests
`T4-AC-7` run the deploy script against a fake platform.
