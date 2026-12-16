#!/usr/bin/env bash
# Shows that every module boundary rule fires (docs/#1/spec.md B1-B6, docs/#2/spec.md B7-B9, ADR 0003).
#
# The check must pass on the current code first. Then, one rule at a time, the script adds a file
# that breaks that rule, runs the check, and passes only if the check fails with exactly that
# rule. Every added file is removed afterwards, also when the script is interrupted. The result
# is written to reports/deps-demo.txt; the exit code is non-zero if any scenario misbehaves.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
REPORT="$ROOT/reports/deps-demo.txt"
cd "$ROOT"

added=()
added_dirs=()
cleanup() {
    if ((${#added[@]} > 0)); then
        rm -f "${added[@]}"
    fi
    if ((${#added_dirs[@]} > 0)); then
        rmdir "${added_dirs[@]}"
    fi
}
trap cleanup EXIT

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

check() {
    pnpm exec depcruise src packages/accounts/src --config .dependency-cruiser.cjs --output-type err 2>&1
}

# add <path> <content>: writes a file that the next scenario relies on.
add() {
    if [[ -e "$1" ]]; then
        echo "deps-demo: $1 already exists; remove it first" >&2
        exit 1
    fi
    # Folders that do not exist yet are created and removed again, deepest first.
    local dir missing=()
    dir="$(dirname "$1")"
    while [[ ! -d "$dir" ]]; do
        missing=("$dir" "${missing[@]}")
        dir="$(dirname "$dir")"
    done
    for dir in "${missing[@]}"; do
        mkdir "$dir"
        added_dirs=("$dir" "${added_dirs[@]}")
    done
    added+=("$1")
    printf '%s\n' "$2" >"$1"
}

# scenario <rule> <title>: the check must fail and report exactly <rule>.
scenario() {
    local rule="$1" title="$2" output status=0 reported
    total=$((total + 1))
    output="$(check)" || status=$?
    reported="$(grep -o -E 'error [A-Za-z0-9-]+' <<<"$output" | cut -d' ' -f2 | sort -u | paste -sd, -)"
    if ((status != 0)) && [[ "$reported" == "$rule" ]]; then
        log "PASS  $title -> rejected by $rule"
    else
        failures=$((failures + 1))
        log "FAIL  $title -> expected only $rule, got exit $status with: ${reported:-none}"
    fi
    log "$(grep -E '^ *error ' <<<"$output" | indent)"
    cleanup
    added=()
    added_dirs=()
}

log "deps-demo $(date -u +%Y-%m-%dT%H:%M:%SZ), source: $(git rev-parse --short HEAD)"
log ""

total=$((total + 1))
if baseline="$(check)"; then
    log "PASS  current code -> no violations"
    log "$(grep -E 'no dependency violations' <<<"$baseline" | indent)"
else
    failures=$((failures + 1))
    log "FAIL  current code -> violations found"
    log "$(indent <<<"$baseline")"
fi

add src/modules/transactions/zz-deps-demo.ts \
    "import { AccountsModule } from '../accounts/accounts.module.js';
export const demo = AccountsModule;"
scenario B1-import-through-index 'B1: transactions imports an accounts file other than index.ts'

add src/zz-deps-demo.ts \
    "import { AccountsModule } from './modules/accounts/accounts.module.js';
export const demo = AccountsModule;"
scenario B1-root-imports-through-index 'B1: the application root imports an accounts file other than index.ts'

add src/zz-deps-demo/helper.ts "export const helper = 1;"
add src/modules/accounts/zz-deps-demo.ts \
    "import { helper } from '../../zz-deps-demo/helper.js';
export const demo = helper;"
scenario B1-import-through-index 'B1: accounts imports a file of a new src/ folder other than index.ts'

add src/modules/budgets/domain/zz-deps-demo.ts \
    "import { Injectable } from '@nestjs/common';
export const demo = Injectable;"
scenario B2-domain-without-nestjs 'B2: budgets domain/ imports NestJS'

add src/modules/budgets/zz-deps-demo-helper.ts \
    "import { Injectable } from '@nestjs/common';
export const helper = Injectable;"
add src/modules/budgets/domain/zz-deps-demo.ts \
    "import { helper } from '../zz-deps-demo-helper.js';
export const demo = helper;"
scenario B2-domain-without-nestjs 'B2: budgets domain/ reaches NestJS through a non-domain file'

add src/modules/budgets/zz-deps-demo.ts \
    "import { CategoriesModule } from '../categories/index.js';
export const demo = CategoriesModule;"
scenario B3-readers-import-no-domain-module 'B3: budgets imports the categories module'

add src/modules/transactions/zz-deps-demo.ts \
    "import { TransfersModule } from '../transfers/index.js';
export const demo = TransfersModule;"
scenario B4-nobody-imports-transfers 'B4: transactions imports the transfers module'

add src/common/zz-deps-demo.ts \
    "import { AccountsModule } from '../modules/accounts/index.js';
export const demo = AccountsModule;"
scenario B5-common-independent 'B5: common imports the accounts module'

add src/modules/accounts/zz-deps-demo-a.ts \
    "import { b } from './zz-deps-demo-b.js';
export const a = (): unknown => b;"
add src/modules/accounts/zz-deps-demo-b.ts \
    "import { a } from './zz-deps-demo-a.js';
export const b = (): unknown => a;"
scenario B5-no-circular 'B5: two accounts files import each other'

add src/modules/categories/zz-deps-demo.ts \
    "import { AccountsModule } from '../accounts/index.js';
export const demo = AccountsModule;"
scenario B6-categories-imports-only-its-edges 'B6: categories imports accounts, an edge the graph does not have'

# B7: no ORM is installed yet, so the import is unresolved; the rule matches the module name.
add src/modules/accounts/zz-deps-demo.ts     "import { PrismaClient } from '@prisma/client';
export const demo = PrismaClient;"
scenario B7-orm-only-in-postgres-adapters 'B7: accounts imports the ORM outside adapters/postgres/'

add src/modules/accounts/adapters/memory/zz-deps-demo-helper.ts "export const helper = 1;"
add src/modules/accounts/zz-deps-demo.ts     "import { helper } from './adapters/memory/zz-deps-demo-helper.js';
export const demo = helper;"
scenario B8-adapters-imported-by-module-file 'B8: an accounts file other than accounts.module.ts imports an adapter'

add src/modules/transactions/adapters/memory/zz-deps-demo.ts     "import { AccountsService } from '../../../accounts/index.js';
export const demo = AccountsService;"
scenario B9-adapters-import-no-other-module 'B9: a transactions adapter imports accounts, an edge B6 allows'

add src/storage/zz-deps-demo.ts     "import { AccountsModule } from '../modules/accounts/index.js';
export const demo = AccountsModule;"
scenario B9-storage-imports-no-domain-module 'B9: storage imports the accounts module'

add packages/accounts/src/zz-deps-demo.ts \
    "import { PrismaService } from '../../../src/storage/index.js';
export const demo = PrismaService;"
scenario L1-library-imports-only-itself 'L1: the accounts library imports the storage of the application'

add src/zz-deps-demo.ts \
    "import { Money } from '../packages/accounts/src/kernel/money.js';
export const demo = Money;"
scenario L2-library-only-through-its-entry 'L2: the application imports a file of the library past its entry'

log ""
log "result: $((total - failures))/$total scenarios behaved as expected"
exit $((failures > 0 ? 1 : 0))
