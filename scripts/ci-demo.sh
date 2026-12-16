#!/usr/bin/env bash
# Shows on GitHub that CI refuses every kind of violation and that main refuses a red pull request
# and a direct push (T4-AC-2, T4-AC-3). The owner of the repository runs it: `make ci-demo`.
#
# It works in a temporary clone of origin: for each violation it pushes a branch ci-demo/<name>
# with one deliberate violation, opens a draft pull request, waits for the run of CI and records
# the failed job; at the end it closes the pull requests and deletes the branches. It needs
# `gh auth login`, the CI workflow on main and the ruleset of main (`make protect`).
# BASE is the ref the violations are made on (default origin/main); a pushed branch, such as
# origin/docs/task-4-report, shows its checks before they are merged.
# The result is written to reports/ci-demo.txt; the exit code is non-zero if any violation did not
# make its job red, turned an unrelated job red, or main accepted something.
set -euo pipefail

ROOT=$(git rev-parse --show-toplevel)
REPORT="$ROOT/reports/ci-demo.txt"
BASE=${BASE:-origin/main}
# At least one violation for every required check of the ruleset.
VIOLATIONS=(format lint types architecture test integration build image commit title)
declare -A JOB=(
    [format]=lint [lint]=lint [types]=typecheck [architecture]=architecture [test]=coverage
    [integration]=integration [build]=build [image]=image [commit]=commits [title]=commits
)
# The other jobs that run the same thing: `integration` and `image` build the application too.
declare -A RELATED=([build]='integration image')
declare -A PR=()
failures=0

mkdir -p "$(dirname "$REPORT")"
: >"$REPORT"

log() {
    printf '%s\n' "$*" | tee -a "$REPORT"
}

pass() {
    log "PASS  $*"
}

fail() {
    failures=$((failures + 1))
    log "FAIL  $*"
}

# Without required checks on main, the merge and the push below would succeed: stop before that.
rules=$(gh api 'repos/{owner}/{repo}/rules/branches/main' --jq '[.[].type] | join(" ")')
for rule in pull_request required_status_checks non_fast_forward; do
    [[ " $rules " == *" $rule "* ]] || {
        log "FAIL  main has no rule $rule: apply the ruleset first (make protect)"
        log 'result: FAIL'
        exit 1
    }
done

WORK=$(mktemp -d)
cleanup() {
    for name in "${!PR[@]}"; do
        gh pr close "${PR[$name]}" >/dev/null 2>&1 || true
        git -C "$WORK/repo" push --quiet origin --delete "ci-demo/$name" >/dev/null 2>&1 || true
    done
    rm -rf "$WORK"
}
trap cleanup EXIT

git clone --quiet "$(git -C "$ROOT" remote get-url origin)" "$WORK/repo"
cd "$WORK/repo"

# A spec file with one test that compares `value` with `expected`.
spec() {
    printf '%s\n' "import { expect, it } from 'vitest';" '' "$2" '' \
        "it('is a violation of make ci-demo', () => {" "    expect(value).toBe($3);" '});' >"$1"
}

# `commit` and `title` change no file: their commit is empty.
violate() {
    case $1 in
        format) sed -i 's/config.port, config.host/config.port,    config.host/' src/main.ts ;;
        lint) printf 'const unused = 1;\n' >>src/main.ts ;;
        # A test is type-checked but not built, and Vitest drops the types.
        types) spec tests/unit/ci-demo.spec.ts "const value: number = 'not a number';" "'not a number'" ;;
        # A file that nothing imports.
        architecture) printf 'export const unused = 1;\n' >tests/support/ci-demo.ts ;;
        test) spec tests/unit/ci-demo.spec.ts 'const value = 1;' 2 ;;
        integration) spec tests/integration/ci-demo.spec.ts 'const value = 1;' 2 ;;
        # Only the build reads this setting. An empty "include" would not do: nest build exits 0.
        build) sed -i 's/tsconfig.build.json/tsconfig.missing.json/' nest-cli.json ;;
        # The image gets devDependencies; only `make image` looks into it.
        image) sed -i 's/ --prod --no-optional / --prod /' Dockerfile ;;
    esac
}

for name in "${VIOLATIONS[@]}"; do
    git checkout --quiet -B "ci-demo/$name" "$BASE"
    violate "$name"
    git add --all
    message="test: break $name on purpose"
    [ "$name" = commit ] && message='fixup! break the commit convention'
    title="test: ci demo, $name"
    [ "$name" = title ] && title='Revert the convention, no type'
    # --no-verify only here: the point is that CI catches what got past the local hooks.
    git commit --quiet --no-verify --allow-empty -m "$message"
    git push --quiet origin "ci-demo/$name"
    PR[$name]=$(gh pr create --draft --base main --head "ci-demo/$name" \
        --title "$title" --body 'Opened by make ci-demo; it must stay red.')
done

for name in "${VIOLATIONS[@]}"; do
    run=''
    for _ in $(seq 60); do
        run=$(gh run list --workflow ci.yml --branch "ci-demo/$name" --event pull_request --limit 1 \
            --json databaseId --jq '.[0].databaseId // empty')
        [ -n "$run" ] && break
        sleep 5
    done
    if [ -z "$run" ]; then
        fail "$name -> no run of CI appeared for ${PR[$name]}"
        continue
    fi
    gh run watch "$run" >/dev/null || true
    url=$(gh run view "$run" --json url --jq .url)
    red=$(gh run view "$run" --json jobs --jq '[.jobs[] | select(.conclusion == "failure") | .name] | join(" ")')
    unrelated=''
    for job in $red; do
        [[ " ${JOB[$name]} ${RELATED[$name]:-} " == *" $job "* ]] || unrelated+=" $job"
    done
    if [[ " $red " != *" ${JOB[$name]} "* ]]; then
        fail "$name -> job ${JOB[$name]} not red (red jobs: ${red:-none}): $url"
    elif [ -n "$unrelated" ]; then
        fail "$name -> job ${JOB[$name]} red, and unrelated ones ($unrelated ): $url"
    else
        pass "$name -> job ${JOB[$name]} red: $url"
    fi
done

# A draft cannot be merged anyway: make it ready, so that only the failed checks refuse the merge.
red_pr=${PR[lint]}
gh pr ready "$red_pr" >/dev/null
if output=$(gh pr merge "$red_pr" --merge 2>&1); then
    fail "gh pr merge of a red pull request -> accepted: $red_pr"
else
    pass "gh pr merge of a red pull request -> refused: $(tr '\n' ' ' <<<"$output")"
fi

git checkout --quiet -B main origin/main
git commit --quiet --no-verify --allow-empty -m 'test: push to main on purpose'
if output=$(git push origin HEAD:main 2>&1); then
    fail 'direct push to main -> accepted'
else
    pass "direct push to main -> refused: $(grep -E 'remote:|rejected|error:' <<<"$output" | tr '\n' ' ')"
fi

if [ "$failures" -eq 0 ]; then
    log 'result: PASS'
else
    log "result: FAIL ($failures)"
    exit 1
fi
