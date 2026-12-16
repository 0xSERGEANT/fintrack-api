#!/usr/bin/env bash
# Shows on GitHub that CI refuses every kind of violation and that main refuses a red pull request
# and a direct push (T4-AC-2, T4-AC-3). The owner of the repository runs it: `make ci-demo`.
#
# It works in a temporary clone of origin: for each violation it pushes a branch ci-demo/<name>
# with one deliberate violation, opens a draft pull request, waits for the run of CI and records
# the failed job; at the end it closes the pull requests and deletes the branches. It needs
# `gh auth login`, the CI workflow on main and the ruleset of main (`make protect`).
# The result is written to reports/ci-demo.txt; the exit code is non-zero if any violation did not
# make its job red, or main accepted something.
set -euo pipefail

ROOT=$(git rev-parse --show-toplevel)
REPORT="$ROOT/reports/ci-demo.txt"
VIOLATIONS=(format lint types test build commit)
declare -A JOB=([format]=lint [lint]=lint [types]=typecheck [test]=coverage [build]=build [commit]=commits)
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

violate() {
    case $1 in
        format) sed -i 's/config.port, config.host/config.port,    config.host/' src/main.ts ;;
        lint) printf 'const unused = 1;\n' >>src/main.ts ;;
        types) printf "export const ciDemo: number = 'not a number';\n" >>src/main.ts ;;
        test)
            printf "%s\n" "import { expect, it } from 'vitest';" '' \
                "it('fails on purpose', () => {" '    expect(1).toBe(2);' '});' \
                >tests/unit/ci-demo.spec.ts
            ;;
        # Only the build reads this setting. An empty "include" would not do: nest build exits 0.
        build) sed -i 's/tsconfig.build.json/tsconfig.missing.json/' nest-cli.json ;;
        commit) printf '\n' >>README.md ;;
    esac
}

for name in "${VIOLATIONS[@]}"; do
    git checkout --quiet -B "ci-demo/$name" origin/main
    violate "$name"
    git add --all
    message="test: break $name on purpose"
    [ "$name" = commit ] && message='a message without a type'
    # --no-verify only here: the point is that CI catches what got past the local hooks.
    git commit --quiet --no-verify -m "$message"
    git push --quiet origin "ci-demo/$name"
    PR[$name]=$(gh pr create --draft --base main --head "ci-demo/$name" \
        --title "test: ci demo, $name" --body 'Opened by make ci-demo; it must stay red.')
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
    if [[ " $red " == *" ${JOB[$name]} "* ]]; then
        pass "$name -> job ${JOB[$name]} red: $url"
    else
        fail "$name -> job ${JOB[$name]} not red (red jobs: ${red:-none}): $url"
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
