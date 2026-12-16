# Staging: values, setup, deploy and rollback

Staging is a Render web service with a Neon PostgreSQL 17
([ADR 0014](../../adr/0014-staging-platform.md)). The owner of the repository sets it up once.

## Values

| Name                          | Where                                         | What it is                                                           |
| ----------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                | Render only: CI has no access to the database | the direct (not pooled) connection string of Neon, `sslmode=require` |
| `JWT_SECRET`                  | Render                                        | signs the tokens: 32 random characters or more                       |
| `JWT_TTL_SECONDS`             | Render                                        | lifetime of a token, for example `3600`                              |
| `SEED_EMAIL`, `SEED_PASSWORD` | Render                                        | the one user; never the values of `.env.example`                     |
| `RENDER_API_KEY`              | a secret of GitHub env. `staging`             | a key of the Render API, limited to the workspace of the service     |
| `RENDER_SERVICE_ID`           | a variable of GitHub env. `staging`           | `srv-…`, in the URL of the service on the Render dashboard           |
| `STAGING_URL`                 | a variable of GitHub env. `staging`           | `https://…onrender.com` of the service                               |

`NODE_ENV=production` comes from the image and `PORT` from Render.

## Setup, once, before the first merge that deploys

1. Neon: create a project with PostgreSQL 17 in the region AWS Frankfurt and copy the direct
   connection string.
2. Render creates a service only from an image that exists. Push one (the password is a personal
   access token with `write:packages`):

    ```sh
    docker login ghcr.io --username 0xSERGEANT
    make image IMAGE=ghcr.io/0xsergeant/fintrack-api:$(git rev-parse HEAD)
    docker push ghcr.io/0xsergeant/fintrack-api:$(git rev-parse HEAD)
    ```

3. On GitHub, open the package `fintrack-api`: under "Manage Actions access" the repository needs
   the role Write; make the package public, or give Render a token with `read:packages`.
4. Render: create a web service from that existing image, region Frankfurt, instance type Free; add
   the variables of the table; set the health check path to `/health`. In "Account Settings → API
   Keys" create a key for the workspace with the right to view and to run deploys.
5. GitHub (`gh secret set` asks for the value, so it stays out of the shell history):

    ```sh
    gh api --method PUT 'repos/{owner}/{repo}/environments/staging'
    gh api --method PUT 'repos/{owner}/{repo}/environments/staging' \
        -F 'deployment_branch_policy[protected_branches]=false' \
        -F 'deployment_branch_policy[custom_branch_policies]=true'
    gh api --method POST 'repos/{owner}/{repo}/environments/staging/deployment-branch-policies' \
        -f name=main -f type=branch
    gh secret set RENDER_API_KEY --env staging
    gh variable set RENDER_SERVICE_ID --env staging --body 'srv-…'
    gh variable set STAGING_URL --env staging --body 'https://<name>.onrender.com'
    ```

## Deploy

A push to `main` runs [ci.yml](../../.github/workflows/ci.yml); when its jobs are green it calls
[deploy.yml](../../.github/workflows/deploy.yml): push the image of the job `image` to GHCR, once per
sha, then `make deploy`, which asks the Render API for that image by digest and
waits up to 10 minutes until Render reports the deploy live, `/health` is 200 and `/version` is the
sha.

The container applies the migrations before it listens and builds the indexes of
[indexes.sql](../../prisma/indexes.sql) in the background
([ADR 0016](../../adr/0016-migrations-at-container-start.md)); its log on Render shows both. A migration
that fails ends the container, and the previous version keeps the traffic.

## Rollback

Automatic: when the release fails, `make deploy` leaves the deploy that was live or rolls back to it,
and the run is red. "The rollback is unproven" in its log means that staging has to be looked at.

By hand, deploy the image of an earlier commit of `main`, in Git Bash:

```sh
export STAGING_URL='https://<name>.onrender.com' RENDER_SERVICE_ID='srv-…'
export RENDER_API_KEY='<the key>' GIT_SHA='<the full sha>'
repository=ghcr.io/0xsergeant/fintrack-api
digest=$(docker buildx imagetools inspect "$repository:$GIT_SHA" --format '{{.Manifest.Digest}}')
IMAGE=$repository@$digest make deploy
```

The database is not rolled back: a migration has to work with the previous version too.
