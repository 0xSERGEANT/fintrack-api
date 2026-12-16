# Staging: values, setup, deploy and rollback

Staging is a Render web service with a Neon PostgreSQL 17
([ADR 0014](../../adr/0014-staging-platform.md)). The owner of the repository sets it up once.

## Values

| Name                          | Where                                         | What it is                                                           |
| ----------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                | Render, and a secret of GitHub env. `staging` | the direct (not pooled) connection string of Neon, `sslmode=require` |
| `JWT_SECRET`                  | Render                                        | signs the tokens: 32 random characters or more                       |
| `JWT_TTL_SECONDS`             | Render                                        | lifetime of a token, for example `3600`                              |
| `SEED_EMAIL`, `SEED_PASSWORD` | Render                                        | the one user; never the values of `.env.example`                     |
| `RENDER_DEPLOY_HOOK_URL`      | a secret of GitHub env. `staging`             | the deploy hook of the service: whoever has it can deploy            |
| `STAGING_URL`                 | a variable of GitHub env. `staging`           | `https://…onrender.com` of the service                               |

`NODE_ENV=production` comes from the image and `PORT` from Render.

## Setup, once, before the first merge that deploys

1. Neon: create a project with PostgreSQL 17 in the region AWS Frankfurt and copy the direct
   connection string.
2. Apply the migrations to it (the application needs its tables to start), in Git Bash:

    ```sh
    DATABASE_URL='<the connection string>' make db-migrate
    ```

3. Render creates a service only from an image that exists. Push one (the password is a personal
   access token with `write:packages`):

    ```sh
    docker login ghcr.io --username 0xSERGEANT
    make image IMAGE=ghcr.io/0xsergeant/fintrack-api:$(git rev-parse HEAD)
    docker push ghcr.io/0xsergeant/fintrack-api:$(git rev-parse HEAD)
    ```

4. On GitHub, open the package `fintrack-api`: under "Manage Actions access" the repository needs
   the role Write; make the package public, or give Render a token with `read:packages`.
5. Render: create a web service from that existing image, region Frankfurt, instance type Free; add
   the variables of the table; set the health check path to `/health`; copy the deploy hook.
6. GitHub (`gh secret set` asks for the value, so it stays out of the shell history):

    ```sh
    gh api --method PUT 'repos/{owner}/{repo}/environments/staging'
    gh secret set RENDER_DEPLOY_HOOK_URL --env staging
    gh secret set DATABASE_URL --env staging
    gh variable set STAGING_URL --env staging --body 'https://<name>.onrender.com'
    ```

## Deploy

A push to `main` runs [ci.yml](../../.github/workflows/ci.yml); when its jobs are green it calls
[deploy.yml](../../.github/workflows/deploy.yml): build and check the image, push it to GHCR tagged
with the sha, `make db-migrate`, then `make deploy`, which calls the hook and waits up to 10 minutes
for `/health` 200 and `/version` equal to the sha.

## Rollback

Automatic: when that wait fails, `make deploy` deploys the sha that staging served before and the
run is red. By hand, deploy the image of an earlier commit of `main`, in Git Bash:

```sh
export STAGING_URL='https://<name>.onrender.com' RENDER_DEPLOY_HOOK_URL='<the hook>'
export GIT_SHA='<the full sha>'
IMAGE=ghcr.io/0xsergeant/fintrack-api:$GIT_SHA make deploy
```

The database is not rolled back: a migration has to work with the previous version too.
