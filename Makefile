SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

.PHONY: help seed-load load profile db-analyze setup dev lint format typecheck deps knip test coverage smoke unit scenarios build prepush verify hooks-demo deps-demo report db-up db-down db-migrate db-indexes db-reset test-int e2e mutation test-db scenarios-db verify-db failure-demo generate commits ci protect image deploy ci-demo staging-check

help: ## Show available targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  %-12s %s\n", $$1, $$2}'

setup: ## Install dependencies from the lockfile and the git hooks
	pnpm install --frozen-lockfile

dev: generate ## Start the API in watch mode (NODE_ENV=development unless set)
	NODE_ENV=$${NODE_ENV:-development} pnpm exec nest start --watch

lint: generate ## Check formatting (Prettier), code (ESLint), shell scripts (ShellCheck), workflows (actionlint) and Markdown links (remark)
	pnpm exec prettier --check .
	pnpm exec eslint . --max-warnings=0
	pnpm exec shellcheck --severity=style scripts/*.sh
	pnpm exec shellcheck --severity=style --shell=sh .husky/pre-commit .husky/commit-msg .husky/pre-push
	pnpm exec github-actionlint
	pnpm exec remark . --frail --quiet --no-stdout

format: ## Format all files with Prettier
	pnpm exec prettier --write .

typecheck: generate ## Type-check the sources
	pnpm exec tsc --noEmit -p tsconfig.json

deps: ## Check the module boundaries of the spec (dependency-cruiser)
	pnpm exec depcruise src packages/accounts/src --config .dependency-cruiser.cjs --output-type err-long

knip: ## Find unused files, exports and dependencies (knip)
	pnpm exec knip --no-progress

# Extra Vitest flags; `make report` adds a JSON reporter to count the tests.
VITEST_FLAGS ?=

test: generate ## Run the tests that need no Docker
	pnpm exec vitest run $(VITEST_FLAGS)

# The tests of `make test` with branch thresholds, then the unit tests alone on budgets.
coverage: generate ## Run all tests with the branch-coverage thresholds of task 3 (reports/coverage/)
	pnpm exec vitest run --coverage $(VITEST_FLAGS)
	pnpm exec vitest run --config vitest.full-module.config.js --coverage

smoke: generate ## Run the smoke tests (app starts, endpoints answer as specified)
	pnpm exec vitest run tests/smoke

unit: generate ## Run the unit tests (domain logic, services over fake ports, errors, logging)
	pnpm exec vitest run tests/unit

scenarios: generate ## Run the scenarios S1-S9 on the in-memory storage, without a database (T2-AC-1)
	STORAGE=memory pnpm exec vitest run tests/scenarios $(VITEST_FLAGS)

build: generate ## Compile the sources to dist/
	pnpm exec nest build

prepush: typecheck smoke unit scenarios deps build ## Checks run by the pre-push git hook

verify: lint typecheck deps knip coverage scenarios build ## Run every check

# The commits that `make commits` checks; CI passes the two ends of a pull request and its title.
FROM ?= origin/main
TO ?= HEAD

commits: ## Check that the commits of FROM..TO but merges, and PR_TITLE when set, are Conventional Commits
	range=$$(git rev-list --no-merges $(FROM)..$(TO)); for commit in $$range; do git log -1 --format=%B $$commit | pnpm exec commitlint; done
	if [ -n "$${PR_TITLE:-}" ]; then printf '%s\n' "$$PR_TITLE" | pnpm exec commitlint; fi

# The required jobs of .github/workflows/ci.yml, in their order (T4-AC-1; needs Docker).
ci: commits lint typecheck deps knip coverage test-int e2e build image ## Run what CI requires of a pull request

image: generate ## Build the Docker image IMAGE (default fintrack-api) and check it (T4-AC-6; needs Docker)
	bash scripts/image-check.sh

deploy: ## Put IMAGE (by digest) on staging, prove the release, roll back on failure (T4-AC-5, T4-AC-7)
	node scripts/deploy.mjs

ci-demo: ## Show on GitHub that CI and main refuse each violation; pushes demo branches (needs gh)
	bash scripts/ci-demo.sh

staging-check: ## Read /health and /version of staging and its last deploy run (needs gh)
	node scripts/staging-check.mjs

protect: ## Print the gh commands that apply the ruleset of main and export it (T4-AC-2)
	@cat scripts/ruleset-commands.sh

hooks-demo: ## Show in a temporary clone that git hooks block bad commits (reports/hooks-demo.txt)
	bash scripts/hooks-demo.sh

deps-demo: ## Break each module boundary rule once and show the check fails (reports/deps-demo.txt)
	bash scripts/deps-demo.sh

generate: ## Generate the Prisma client and the build info (sha of /version); neither is in git
	pnpm exec prisma generate
	node scripts/write-build-info.mjs
	pnpm exec tsc -p packages/accounts/tsconfig.build.json

db-up: ## Start PostgreSQL in Docker and wait until it is healthy
	docker compose up -d --wait db

db-down: ## Stop PostgreSQL; the data stays in the Docker volume
	docker compose down

db-migrate: ## Apply the migrations of prisma/migrations to the database of DATABASE_URL
	pnpm exec prisma migrate deploy

seed-load: ## Replace the data of DATABASE_URL with the load data set (SEED_LOAD_RESET=yes if not local)
	node scripts/seed-load.mjs

load: generate ## Run the load scenarios against TARGET=local|staging (needs Docker)
	node scripts/load.mjs

profile: generate ## Profile the local application under MIX load (needs Docker)
	node scripts/profile.mjs

db-analyze: generate ## EXPLAIN ANALYZE the queries of the load scenarios (needs Docker)
	node scripts/db-analyze.mjs

db-indexes: ## Build the indexes of prisma/indexes.sql in the database of DATABASE_URL, after db-migrate
	node scripts/db-indexes.mjs

db-reset: ## Delete the local database and its volume, start it again and migrate it
	docker compose down --volumes
	$(MAKE) db-up
	$(MAKE) db-migrate
	$(MAKE) db-indexes

# Both start their own PostgreSQL in a container (ADR 0011): Docker must run, `make db-up` is not needed.
test-int: generate ## Run the integration tests and the scenarios on a real PostgreSQL (T3-AC-4; needs Docker)
	pnpm exec vitest run --config vitest.integration.config.js $(VITEST_FLAGS)

# The sha is fixed once, so the build and the journey that reads /version agree on it.
e2e: ## Build, start the application on a real PostgreSQL and run the journey (T3-AC-5; needs Docker)
	export GIT_SHA="$${GIT_SHA:-$$(git rev-parse HEAD)}"; 	$(MAKE) build; 	pnpm exec vitest run --config vitest.e2e.config.js $(VITEST_FLAGS)

# Extra Stryker flags; `make report` adds --force, so that its score comes from a full run.
STRYKER_FLAGS ?=

mutation: generate ## Mutate the critical logic; fails below the score of task 3 (reports/mutation/)
	pnpm exec stryker run $(STRYKER_FLAGS)

# The name that the criteria of task #2 use for these tests.
test-db: test-int ## Same as `make test-int`

# The same files as `make scenarios`, unchanged; each file starts from an emptied, migrated database.
scenarios-db: generate ## Run the scenarios S1-S9 on PostgreSQL (T2-AC-2; the database must be up and migrated)
	STORAGE=postgres pnpm exec vitest run tests/scenarios --no-file-parallelism $(VITEST_FLAGS)

verify-db: db-up db-migrate db-indexes scenarios-db test-db ## Start and migrate PostgreSQL, then run the scenarios and the tests that need it

failure-demo: build db-up db-migrate ## Stop and start the database under the running application, show 503 and recovery (reports/failure-demo.txt)
	bash scripts/failure-demo.sh

report: ## Write docs/#T/report.md from fresh runs of every check (make report T=1)
	@test -n "$(T)" || { echo "usage: make report T=<task number>" >&2; exit 2; }
	node scripts/report.mjs $(T)
