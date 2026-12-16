#!/usr/bin/env bash
# `make image`: build the Docker image of IMAGE and check it (T4-AC-6): a non-root user, no
# devDependencies and no .env inside, no secret in any layer, the history or the environment, and a
# start with a production configuration against an empty throwaway database on the PostgreSQL of
# docker-compose.yml, which the container migrates itself, and not at all without one (T4-AC-8).
set -euo pipefail

image=${IMAGE:-fintrack-api}
scanner=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
sha=${GIT_SHA:-$(git rev-parse HEAD)}
container=fintrack-image-check
database=fintrack_image_check
# A fresh clone and CI have no .env: the example has working local values.
env_file=.env
[ -f .env ] || env_file=.env.example
compose=(docker compose --env-file "$env_file")

fail() {
    echo "make image: $*" >&2
    exit 1
}

docker build --build-arg "GIT_SHA=$sha" --tag "$image" .

user=$(docker run --rm --entrypoint id "$image" -u)
[ "$user" != 0 ] || fail 'the image runs as root'

# Run inside the image: what its package.json calls a devDependency must not be installed, unless an
# installed package depends on it itself (`pg` of the Prisma adapter, for one).
# shellcheck disable=SC2016 # the quotes keep the script of node from the shell.
docker run --rm --entrypoint node "$image" -e '
const fs = require("node:fs");
const dev = Object.keys(require("/app/package.json").devDependencies);
const store = "/app/node_modules/.pnpm";
const installed = new Map();
for (const dir of fs.readdirSync(store)) {
    const at = dir.indexOf("@", 1);
    if (at > 0) installed.set(dir.slice(0, at).replace("+", "/"), dir);
}
const needed = new Set();
for (const [name, dir] of installed) {
    const manifest = require(`${store}/${dir}/node_modules/${name}/package.json`);
    for (const dependency of Object.keys(manifest.dependencies ?? {})) needed.add(dependency);
}
const found = dev.filter((name) => installed.has(name) && !needed.has(name));
const env = fs.readdirSync("/app", { recursive: true }).filter((file) => /(^|\/)\.env/.test(file));
if (found.length > 0 || env.length > 0) {
    console.error(`in the image: ${[...found, ...env].join(", ")}`);
    process.exit(1);
}
' || fail 'the image holds devDependencies or .env files'

variables=$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$image")
if grep -qE '^(DATABASE_URL|JWT_SECRET|SEED_PASSWORD|POSTGRES_PASSWORD)=' <<<"$variables"; then
    fail 'the image sets a secret in its environment'
fi

# The names above cannot find a key in a file or in a variable of another name: the scanner can.
docker save "$image" |
    docker run --interactive --rm --env "GITLEAKS_CONFIG_TOML=$(cat scripts/image-secrets.toml)" \
        --entrypoint sh "$scanner" -c "$(cat scripts/image-scan.sh)" ||
    fail 'the secret scanner found something in the image'

"${compose[@]}" up -d --wait db
# shellcheck disable=SC2016 # the variables are those of the database container.
credentials=$("${compose[@]}" exec -T db sh -c 'printf %s "$POSTGRES_USER:$POSTGRES_PASSWORD"')
db_user=${credentials%%:*}
psql() {
    "${compose[@]}" exec -T db psql --quiet -v ON_ERROR_STOP=1 -U "$db_user" -d postgres -c "$1"
}

cleanup() {
    docker rm --force "$container" >/dev/null 2>&1
    psql "DROP DATABASE IF EXISTS $database WITH (FORCE)"
}
trap cleanup EXIT
cleanup
psql "CREATE DATABASE $database"

network=$(docker inspect --format '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}}{{end}}' \
    "$("${compose[@]}" ps -q db)")
secret() {
    node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))'
}
password=$(secret)
docker run --detach --name "$container" --network "$network" --publish 127.0.0.1::3000 \
    --health-interval 1s \
    --env "DATABASE_URL=postgresql://$credentials@db:5432/$database" \
    --env "JWT_SECRET=$(secret)" --env JWT_TTL_SECONDS=3600 \
    --env SEED_EMAIL=owner@example.com --env "SEED_PASSWORD=$password" \
    "$image" >/dev/null

health=starting
for _ in $(seq 60); do
    health=$(docker inspect --format '{{.State.Health.Status}}' "$container")
    [ "$health" = healthy ] && break
    sleep 1
done
if [ "$health" != healthy ]; then
    docker logs "$container" >&2
    fail 'the container did not become healthy'
fi

# /version is the sha of the build, and a login of the seed user needs the database and argon2.
# shellcheck disable=SC2016 # the quotes keep the script of node from the shell.
BASE="http://$(docker port "$container" 3000)" SHA="$sha" PASSWORD="$password" node -e '
const { BASE, SHA, PASSWORD } = process.env;
(async () => {
    const version = await (await fetch(`${BASE}/version`)).json();
    if (version.sha !== SHA) throw new Error(`/version is ${version.sha}, not ${SHA}`);
    const login = await fetch(`${BASE}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "owner@example.com", password: PASSWORD }),
    });
    if (login.status !== 200) throw new Error(`login answered ${login.status}`);
})().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
' || {
    docker logs "$container" >&2
    fail 'the application in the container does not answer as expected'
}

# The indexes are built in the background of the start, each by its own statement.
wanted=$(grep -c '^CREATE INDEX' prisma/indexes.sql)
built=0
for _ in $(seq 30); do
    built=$(docker logs "$container" 2>&1 | grep -c '^db-indexes: .* is ready$' || true)
    [ "$built" = "$wanted" ] && break
    sleep 1
done
[ "$built" = "$wanted" ] || fail "the container built $built of $wanted indexes"

# Port 1 answers nothing: a version that cannot migrate must stop, not serve.
if docker run --rm --env DATABASE_URL=postgresql://nobody@127.0.0.1:1/none "$image" >/dev/null 2>&1; then
    fail 'the container started without its migrations'
fi

echo "make image: $image runs as uid $user, without devDependencies or .env, /version $sha"
