#!/usr/bin/env bash
# Shows in a throwaway clone that the git hooks block bad commits and pushes.
#
# Nothing is committed or pushed in this repository: every commit goes to the temporary clone
# and the only push target is a temporary bare repository next to it. Uncommitted changes of
# this working tree are copied into the clone first, so the demo checks the current state.
# The result is written to reports/hooks-demo.txt; the exit code is non-zero if any scenario
# behaves differently than expected.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
REPORT="$ROOT/reports/hooks-demo.txt"
WORK="$(mktemp -d)"
CLONE="$WORK/repo"
trap 'rm -rf "$WORK"' EXIT
export NO_COLOR=1 FORCE_COLOR=0

failures=0
total=0

mkdir -p "$(dirname "$REPORT")"
: >"$REPORT"

log() {
    printf '%s\n' "$*" | tee -a "$REPORT"
}

indent() {
    sed 's/^/        /'
}

# scenario <accepted|rejected> <evidence regex> <title> <command...>
# Passes only if the command has the expected outcome and its output matches the evidence,
# so a commit rejected for an unrelated reason does not count.
scenario() {
    local expected="$1" evidence="$2" title="$3"
    shift 3
    local output actual lines
    total=$((total + 1))
    if output="$("$@" 2>&1)"; then actual=accepted; else actual=rejected; fi
    output="$(printf '%s\n' "$output" | sed 's/\x1b\[[0-9;]*m//g')"
    if [[ "$actual" == "$expected" ]] && lines="$(grep -E -m3 -- "$evidence" <<<"$output")"; then
        log "PASS  $title -> $actual"
        log "$(indent <<<"$lines")"
    else
        failures=$((failures + 1))
        log "FAIL  $title -> expected $expected with output matching /$evidence/, got $actual"
        log "$(tail -n 15 <<<"$output" | indent)"
    fi
}


# Every scenario starts from the same base commit, so a hook that misbehaves fails only its own
# scenario instead of leaving state behind for the next one.
reset_to_base() {
    git reset -q --hard "$BASE"
    git clean -qfd
}

# --- Prepare the clone -----------------------------------------------------------------------

git clone -q "$ROOT" "$CLONE"
dirty="$(git -C "$ROOT" status --porcelain | wc -l | tr -d ' ')"
(
    cd "$ROOT"
    git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' file; do
        if [[ -e "$file" ]]; then
            mkdir -p "$CLONE/$(dirname "$file")"
            cp "$file" "$CLONE/$file"
        fi
    done
    git ls-files -z --deleted | while IFS= read -r -d '' file; do
        rm -f "$CLONE/$file"
    done
)

cd "$CLONE"
git config user.name "hooks-demo"
git config user.email "hooks-demo@example.invalid"
if ! pnpm install --frozen-lockfile --prefer-offline >"$WORK/install.log" 2>&1; then
    cat "$WORK/install.log"
    echo "hooks-demo: pnpm install failed in the temporary clone" >&2
    exit 1
fi

log "hooks-demo $(date -u +%Y-%m-%dT%H:%M:%SZ)"
log "source: $(git -C "$ROOT" rev-parse --short HEAD), uncommitted paths copied: $dirty"
log "hooks path in clone: $(git config --get core.hooksPath)"
log ""

if [[ -n "$(git status --porcelain)" ]]; then
    git add -A
    if ! git commit -q -m "chore: copy uncommitted working tree" >"$WORK/sync.log" 2>&1; then
        cat "$WORK/sync.log"
        echo "hooks-demo: the current working tree does not pass the pre-commit hook" >&2
        exit 1
    fi
fi
BASE="$(git rev-parse HEAD)"

git init -q --bare "$WORK/remote.git"
git remote add demo "$WORK/remote.git"

# --- pre-commit ------------------------------------------------------------------------------

reset_to_base
printf 'export const parse = (input: string): any => JSON.parse(input);\n' >src/eslint-violation.ts
git add src/eslint-violation.ts
scenario rejected 'no-explicit-any' 'pre-commit: ESLint violation' \
    git commit -m "feat: add json parser"

reset_to_base
printf 'export const answer   =   42;\n' >src/format-violation.ts
git add src/format-violation.ts
scenario rejected '\[warn\] src/format-violation\.ts' 'pre-commit: formatting violation' \
    git commit -m "feat: add answer constant"

reset_to_base
printf '# Notes\n\nSee [the guide](does-not-exist.md).\n' >notes.md
git add notes.md
scenario rejected 'Cannot find file' 'pre-commit: broken Markdown link' \
    git commit -m "docs: add notes"

reset_to_base
cat >scripts/shellcheck-violation.sh <<'SCRIPT'
#!/usr/bin/env bash
echo $1
SCRIPT
git add scripts/shellcheck-violation.sh
scenario rejected 'SC2086' 'pre-commit: ShellCheck violation' \
    git commit -m "build: add helper script"

reset_to_base
cat >.husky/pre-push <<'HOOK'
cd $HOME
make prepush
HOOK
git add .husky/pre-push
scenario rejected 'SC2164' 'pre-commit: ShellCheck violation in a Husky hook' \
    git commit -m "build(hooks): change pre-push"

# --- commit-msg ------------------------------------------------------------------------------
# A .txt file matches no lint-staged pattern, so these scenarios depend on commit-msg only.

reset_to_base
printf 'hooks demo\n' >hooks-demo-note.txt
git add hooks-demo-note.txt
scenario rejected 'type may not be empty' 'commit-msg: "fixed stuff"' \
    git commit -m "fixed stuff"

reset_to_base
printf 'hooks demo\n' >hooks-demo-note.txt
git add hooks-demo-note.txt
scenario accepted 'docs: add hooks demo note' 'commit-msg: valid Conventional Commit' \
    git commit -m "docs: add hooks demo note"

# --- pre-push --------------------------------------------------------------------------------
# Each push targets its own branch, so a later push cannot be rejected as a non-fast-forward if
# an earlier one was wrongly accepted.

# commit_setup <message>: commits the staged change a pre-push scenario needs. It must pass
# pre-commit and commit-msg, so that only pre-push can reject the push.
commit_setup() {
    if ! git commit -q -m "$1" >"$WORK/setup.log" 2>&1; then
        cat "$WORK/setup.log"
        echo "hooks-demo: could not commit \"$1\" needed for a pre-push scenario" >&2
        exit 1
    fi
}

reset_to_base
sed -i "s/@Controller('health')/@Controller('healthz')/" src/health/health.controller.ts
git add src/health/health.controller.ts
commit_setup "refactor: rename health route"
scenario rejected 'expected 404 to be 200' 'pre-push: smoke test fails' \
    git push demo HEAD:refs/heads/broken-smoke

# Type-checks (tsconfig.json covers src and tests) and passes the smoke test, but the build
# (tsconfig.build.json, rootDir src) cannot compile production code that imports test code.
reset_to_base
printf 'export const fixture = 1;\n' >tests/build-fixture.ts
printf "import { fixture } from '../tests/build-fixture.js';\n\nexport const value = fixture;\n" \
    >src/build-violation.ts
git add tests/build-fixture.ts src/build-violation.ts
commit_setup "feat: reuse test fixture"
scenario rejected 'TS6059' 'pre-push: build fails' \
    git push demo HEAD:refs/heads/broken-build

reset_to_base
scenario accepted 'HEAD -> main' 'pre-push: all checks pass' \
    git push demo HEAD:refs/heads/main

log ""
log "result: $((total - failures))/$total scenarios behaved as expected"
exit $((failures > 0 ? 1 : 0))
