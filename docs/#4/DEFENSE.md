# Task #4 - CI/CD and deployment

Every claim points at a file or a commit; `git show <sha>` shows a commit.

## What and why

Until this task the checks of tasks #1 to #3 ran only by hand and nothing was deployed. Task #4
blocks a merge that fails them and puts every commit of `main` on staging
([spec.md](../%234/spec.md)).

## Top 3 discrepancies and cut corners

From [audit.md](../%234/audit.md). The criteria changed in the spec first (`644b06c`), then each fix.

| ID          | Discrepancy                                                                                                 | Prompt                                | Feedback                                         | Spec change                                                                 | Fix                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| T4-CD-1     | The deploy said "rolled back" without seeing one, and was green while staging already served the sha.       | [04](../../ai/prompts/%234/04-cd.txt) | A rollback that was not observed did not happen. | T4-AC-7-rev2: the platform reports that deploy live, else unproven.         | `d8068f5`, [deploy.mjs](../../scripts/deploy.mjs), [test](../../tests/tooling/deploy.spec.ts) |
| T4-AI-CUT-1 | "No secrets in the image" was four variable names and `.env`: a private key in a layer passed `make image`. | [04](../../ai/prompts/%234/04-cd.txt) | A list of four names is not "no secrets".        | T4-AC-6-rev2: a scanner reads every layer, the history and the environment. | `ac5c6d0`, [image-scan.sh](../../scripts/image-scan.sh)                                       |
| T4-CI-1     | `fixup!`, `squash!` and `Revert …` passed the commit check, so a dirty PR could be merged.                  | [03](../../ai/prompts/%234/03-ci.txt) | A tool's default ignores are part of the rule.   | T4-AC-3-rev2: every commit except a merge commit is Conventional.           | `01b9649`, [commitlint.config.js](../../commitlint.config.js)                                 |

The other three: the deploy now ships by digest the image that the job `image` checked (T4-CD-2,
`3849874`), the report compares every ruleset parameter and rejects a second ruleset (T4-AI-CUT-2,
`6323d34`), and `make ci-demo` breaks every required check on its own (T4-AI-CUT-3, `f9c3c7b`).
T4-CD-2 is proven only by the first deploy after the merge of these fixes; the branch policy of the
environment `staging` (T4-CD-3) is a repository setting, [commands](../%234/staging.md).

## Key decision: Render with Neon for staging

[ADR 0014](../../adr/0014-staging-platform.md). Alternatives: Fly.io (not free beyond a trial), Railway
(one monthly credit for application and database, so staging can stop mid-month) and a VPS (costs
money, patching and backups are mine). Render runs the image of CI and gives a failing version no
traffic, Neon offers PostgreSQL 17, both free. The price: the service sleeps after 15 idle
minutes, and the proof of a release needs an API key of Render.

Migrations run at the start of the container, not on the runner, so CI has no access to the database
([ADR 0016](../../adr/0016-migrations-at-container-start.md), T4-CD-4). Render gives the new version no
traffic before it listens, which is after the migrations; indexes are built apart, in the background.

## Verification

`make setup && make staging-check && make report T=4` writes [report.md](../%234/report.md): the criteria,
the last CI run on `main` with its deploy, the ruleset and the red runs of `make ci-demo`. The last
one pushes branches, so the owner of the repository runs it first; `make staging-check` needs `gh`.

Version: `curl https://fintrack-api-h9pk.onrender.com/version` returns the sha of the last merge
commit of `main` (`git rev-parse origin/main`).
