#!/usr/bin/env bash
# `make protect` prints this file; the owner of the repository runs the commands, in Git Bash.
# They create or update the ruleset of main from .github/rulesets/main.json and export the live
# one to reports/ruleset.json for the report (T4-AC-2). They need `gh auth login` with admin
# rights on the repository.

id=$(gh api 'repos/{owner}/{repo}/rulesets' --jq '.[] | select(.name == "main") | .id')
gh api --method "$([ -n "$id" ] && echo PUT || echo POST)" \
    "repos/{owner}/{repo}/rulesets${id:+/$id}" --input .github/rulesets/main.json >/dev/null
id=$(gh api 'repos/{owner}/{repo}/rulesets' --jq '.[] | select(.name == "main") | .id')
mkdir -p reports
gh api "repos/{owner}/{repo}/rulesets/$id" >reports/ruleset.json
