---
status: accepted
date: 2026-12-16
---

# 0013 CI and branch protection

## Context and Problem Statement

A merge into `main` must be impossible while a check fails
([spec, Merge policy](../docs/%234/spec.md)). The checks are make targets; two of them
(`make test-int`, `make e2e`) need Docker for Testcontainers. The repository is on GitHub. Plan
limits below were read in the vendors' documentation on 2026-12-16.

## Decision Drivers

- A merge is blocked by named required checks, for the owner too.
- Docker on the runner.
- A cache for the pnpm store.
- Cost for one developer.
- The course stack.

## Considered Options

1. GitHub Actions - its workflows and a ruleset on `main`.
2. GitLab CI - pipelines on a mirror of the repository.
3. CircleCI - a hosted service connected to the repository.
4. Jenkins - self-hosted on an own server.
5. Local hooks - only the git hooks of task #1.

## Decision Outcome

Chosen option: "GitHub Actions", because the checks report to the same
place that merges, a ruleset blocks the merge by job name, and nothing else has to be connected or
hosted. It is also the course stack.

## Consequences

- Good, because the ruleset is a JSON file of the repository and can be reviewed like code.
- Good, because GitHub-hosted runners are free for a public repository.
- Bad, because [rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
  work on a private repository only with GitHub Pro or above.
- Bad, because a private repository has a monthly quota: 12 USD of usage on GitHub Free and 18 USD
  on Pro ([billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)),
  about 2,000 and 3,000 Linux minutes by my calculation.
- Bad, because the workflow syntax ties the pipeline to GitHub; the make targets limit what a move
  would rewrite.
- Bad, because the ruleset is applied by hand: the file can differ from the live settings until it
  is applied again.

Pros and cons of the rejected options:

- GitLab CI: good, because it has its own runners and merge rules; bad, because the pull requests
  stay on GitHub, the mirror must be kept, and the free tier gives 400 compute minutes a month
  ([pricing](https://about.gitlab.com/pricing/)).
- CircleCI: good, because the free plan gives 30,000 credits a month
  ([pricing](https://circleci.com/pricing/)); bad, because it is a second account with access to the
  code, and GitHub still needs a ruleset.
- Jenkins: good, because nothing limits its minutes; bad, because a server must be paid, updated and
  secured for one developer.
- Local hooks: good, because they are free and already there; bad, because `--no-verify` skips
  them and they block no merge.

## Confirmation

`make protect` prints the commands that apply `.github/rulesets/main.json` and export the live
ruleset; `make ci-demo` shows that a red pull request cannot be merged (T4-AC-2, T4-AC-3).
