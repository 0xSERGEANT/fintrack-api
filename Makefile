SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

.PHONY: help setup dev typecheck build verify

help: ## Show available targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  %-12s %s\n", $$1, $$2}'

setup: ## Install dependencies from the lockfile
	pnpm install --frozen-lockfile

dev: ## Start the API in watch mode
	pnpm exec nest start --watch

typecheck: ## Type-check the sources
	pnpm exec tsc --noEmit -p tsconfig.json

build: ## Compile the sources to dist/
	pnpm exec nest build

verify: ## Run every check
	typecheck build
