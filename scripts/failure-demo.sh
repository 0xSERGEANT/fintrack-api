#!/usr/bin/env bash
# Shows how the application behaves when its database stops and comes back (docs/#2/spec.md, T2-AC-6).
#
# Starts the compiled application against the database of DATABASE_URL (`make db-up db-migrate
# build` first), then: a request succeeds; the database container is stopped; a request answers
# 503 with Retry-After within the timeout, /health stays 200 and /health/ready is 503; the
# container is started again; a request succeeds without restarting the application. Last, the
# application's log must hold no SQL, stack trace or connection string. The result is written to
# reports/failure-demo.txt; the exit code is non-zero if any step behaves otherwise.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
REPORT="$ROOT/reports/failure-demo.txt"
cd "$ROOT"

if [[ -f .env ]]; then
    set -a
    # shellcheck source=/dev/null
    . ./.env
    set +a
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "failure-demo: DATABASE_URL is not set (see .env.example)" >&2
    exit 1
fi

PORT="${FAILURE_DEMO_PORT:-3217}"
BASE="http://127.0.0.1:$PORT"
# The longest a client waits for the 503 (docs/#2/spec.md): 3 s when the database is down, and the
# statement timeout plus 1 s when it is silent.
LIMIT_SECONDS=3
STATEMENT_TIMEOUT_SECONDS=5
SILENT_LIMIT_SECONDS=$((STATEMENT_TIMEOUT_SECONDS + 1))
EMAIL="failure-demo@example.com"
PASSWORD="failure-demo-password"

WORK="$(mktemp -d)"
LOG="$WORK/app.log"
app_pid=""
cleanup() {
    if [[ -n "$app_pid" ]]; then
        kill "$app_pid" 2>/dev/null || true
    fi
    # Leave the database running, as it was found, and without the demo's user and accounts.
    docker compose unpause db >/dev/null 2>&1 || true
    docker compose up -d --wait db >/dev/null 2>&1 || true
    docker compose exec -T db psql -q -U "${POSTGRES_USER:-fintrack}" -d "${POSTGRES_DB:-fintrack}"         -c "DELETE FROM accounts WHERE user_id IN (SELECT id FROM users WHERE email = '$EMAIL')"         -c "DELETE FROM users WHERE email = '$EMAIL'" >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT

failures=0
mkdir -p "$(dirname "$REPORT")"
: >"$REPORT"

log() {
    printf '%s\n' "$*" | tee -a "$REPORT"
}

# verdict <ok|fail> <what>: one line per step, and the count of failed steps.
verdict() {
    if [[ "$1" == ok ]]; then
        log "PASS  $2"
    else
        log "FAIL  $2"
        failures=$((failures + 1))
    fi
}

# expect <text if it holds> <text if not> <command...>: runs the command and records the verdict.
expect() {
    local pass="$1" fail="$2"
    shift 2
    if "$@"; then
        verdict ok "$pass"
    else
        verdict fail "$fail"
    fi
}

# request <name> <curl args...>: status, Retry-After, seconds and body of the answer, in
# $WORK/<name>.{status,retry,time,body}.
request() {
    local name="$1"
    shift
    curl -s --max-time 10 -D "$WORK/$name.headers" -o "$WORK/$name.body" \
        -w '%{http_code} %{time_total}' "$@" >"$WORK/$name.out" || true
    # curl writes no newline, so `read` reports end of file; the values are read all the same.
    read -r status seconds <"$WORK/$name.out" || true
    echo "$status" >"$WORK/$name.status"
    echo "$seconds" >"$WORK/$name.time"
    grep -i '^retry-after:' "$WORK/$name.headers" | tr -d '\r' | awk '{print $2}' >"$WORK/$name.retry" || true
}

status_of() { cat "$WORK/$1.status"; }
retry_of() { cat "$WORK/$1.retry"; }
time_of() { cat "$WORK/$1.time"; }

wait_for() {
    local tries="$1"
    shift
    for ((i = 0; i < tries; i++)); do
        if "$@"; then
            return 0
        fi
        sleep 1
    done
    return 1
}

log "failure-demo: the application against its database, stopped and started again"

NODE_ENV=production LOG_LEVEL=info PORT="$PORT" HOST=127.0.0.1 STORAGE=postgres \
    DB_STATEMENT_TIMEOUT_MS=$((STATEMENT_TIMEOUT_SECONDS * 1000)) \
    JWT_SECRET="failure-demo-secret-0123456789abcdef" JWT_TTL_SECONDS=3600 \
    SEED_EMAIL="$EMAIL" SEED_PASSWORD="$PASSWORD" \
    node dist/main.js >"$LOG" 2>&1 &
app_pid=$!

up() { curl -s -o /dev/null --max-time 2 "$BASE/health" && return 0 || return 1; }
if ! wait_for 30 up; then
    cat "$LOG" >&2
    echo "failure-demo: the application did not start" >&2
    exit 1
fi

TOKEN="$(curl -s --max-time 10 -X POST "$BASE/auth/login" -H 'content-type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).accessToken))')"
AUTH=(-H "authorization: Bearer $TOKEN")

log ""
log "1. database running"
request before "${AUTH[@]}" "$BASE/accounts"
expect "GET /accounts answers 200" "GET /accounts answers $(status_of before), expected 200"     test "$(status_of before)" = 200
request ready_before "$BASE/health/ready"
expect "GET /health/ready answers 200" "GET /health/ready answers $(status_of ready_before), expected 200"     test "$(status_of ready_before)" = 200

log ""
log "2. database paused, so it is silent and does not refuse (docker compose pause db)"
docker compose pause db >/dev/null
request silent "${AUTH[@]}" "$BASE/accounts"
expect "GET /accounts answers 503" "GET /accounts answers $(status_of silent), expected 503"     test "$(status_of silent)" = 503
expect "the answer carries Retry-After: 5" "Retry-After is '$(retry_of silent)', expected 5"     test "$(retry_of silent)" = 5
expect "the answer came in $(time_of silent) s, within $SILENT_LIMIT_SECONDS s"     "the answer took $(time_of silent) s, more than $SILENT_LIMIT_SECONDS s"     awk -v t="$(time_of silent)" -v l="$SILENT_LIMIT_SECONDS" 'BEGIN { exit !(t <= l) }'
request silent_write "${AUTH[@]}" -X POST "$BASE/accounts" -H 'content-type: application/json'     -d '{"name":"Silent","currency":"UAH"}'
expect "POST /accounts answers 503" "POST /accounts answers $(status_of silent_write), expected 503"     test "$(status_of silent_write)" = 503
docker compose unpause db >/dev/null
unpaused() {
    request unpaused "${AUTH[@]}" "$BASE/accounts"
    [[ "$(status_of unpaused)" == 200 ]]
}
wait_for 15 unpaused || true
expect "GET /accounts answers 200 once it is resumed" "GET /accounts answers $(status_of unpaused), expected 200"     test "$(status_of unpaused)" = 200

log ""
log "3. database stopped (docker compose stop db)"
docker compose stop db >/dev/null
request down "${AUTH[@]}" "$BASE/accounts"
expect "GET /accounts answers 503" "GET /accounts answers $(status_of down), expected 503"     test "$(status_of down)" = 503
expect "the answer carries Retry-After: 5" "Retry-After is '$(retry_of down)', expected 5"     test "$(retry_of down)" = 5
expect "the answer came in $(time_of down) s, within $LIMIT_SECONDS s"     "the answer took $(time_of down) s, more than $LIMIT_SECONDS s"     awk -v t="$(time_of down)" -v l="$LIMIT_SECONDS" 'BEGIN { exit !(t <= l) }'
expect "the answer is problem+json" "the answer is not problem+json"     grep -q 'application/problem+json' "$WORK/down.headers"
request write_down "${AUTH[@]}" -X POST "$BASE/accounts" -H 'content-type: application/json'     -d '{"name":"Offline","currency":"UAH"}'
expect "POST /accounts answers 503" "POST /accounts answers $(status_of write_down), expected 503"     test "$(status_of write_down)" = 503
request live_down "$BASE/health"
expect "GET /health (liveness) still answers 200" "GET /health answers $(status_of live_down), expected 200"     test "$(status_of live_down)" = 200
request ready_down "$BASE/health/ready"
expect "GET /health/ready (readiness) answers 503" "GET /health/ready answers $(status_of ready_down), expected 503"     test "$(status_of ready_down)" = 503

log ""
log "4. database started again (docker compose up), the application is not restarted"
docker compose up -d --wait db >/dev/null
back() {
    request after "${AUTH[@]}" "$BASE/accounts"
    [[ "$(status_of after)" == 200 ]]
}
wait_for 15 back || true
expect "GET /accounts answers 200 again" "GET /accounts answers $(status_of after), expected 200"     test "$(status_of after)" = 200
request ready_after "$BASE/health/ready"
expect "GET /health/ready answers 200 again" "GET /health/ready answers $(status_of ready_after), expected 200"     test "$(status_of ready_after)" = 200
request write_after "${AUTH[@]}" -X POST "$BASE/accounts" -H 'content-type: application/json'     -d '{"name":"Back","currency":"UAH"}'
expect "POST /accounts answers 201 again" "POST /accounts answers $(status_of write_after), expected 201"     test "$(status_of write_after)" = 201
expect "the same process (pid $app_pid) served both" "the application process is gone"     kill -0 "$app_pid"

log ""
log "5. what the answers and the log hold"
leaks=0
for pattern in 'SELECT ' 'INSERT ' 'SQLSTATE' '^ +at ' 'prisma\.\$'; do
    if grep -Eqi -- "$pattern" "$LOG" "$WORK/down.body" "$WORK/write_down.body" "$WORK/silent.body"; then
        log "      found /$pattern/"
        leaks=$((leaks + 1))
    fi
done
# The password of the connection string, wherever it is.
password="$(node -e 'console.log(decodeURIComponent(new URL(process.argv[1]).password))' "$DATABASE_URL")"
if [[ -n "$password" ]] && grep -qF -- "$password" "$LOG" "$WORK/down.body" "$WORK/write_down.body"; then
    log "      found the password of DATABASE_URL"
    leaks=$((leaks + 1))
fi
expect "no SQL, stack trace or connection string in the log or the answers"     "$leaks kinds of internals in the log or the answers" test "$leaks" -eq 0
log "      the log has $(wc -l <"$LOG" | tr -d ' ') lines; the outage is logged as: $(grep -m1 -o 'database_unavailable: [^"]*' "$LOG")"

log ""
if ((failures == 0)); then
    log "failure-demo: all steps behave as docs/#2/spec.md says"
else
    log "failure-demo: $failures step(s) do not"
    exit 1
fi
