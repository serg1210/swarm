---
title: Audit the live page against GitHub every 30 minutes
outcome: Anyone can see, with numbers, whether the page shows all work and shows it correctly
feature: Observability
size: M
status: draft
after: "board-command"
paths: ["src/audit.mjs", "src/cli.mjs", "docs/**", "test/**"]
---
## Status

Draft. `core/status-model` is merged. Held until `core/board-command` merges (`swarm board --audit` extends it) and the owner settles what the acceptance leaves open: whether `intentCoverage` and `silentGaps` count the page or GitHub, the fields of a `misses` row, and how it links without a `repo` argument.
It edits `src/cli.mjs`, which is in the stricter review tier: the submission needs two approvals.

## Goal

Nothing checks that the project page matches reality. Add an audit that compares the published
page data with what GitHub shows, item by item, and reports the gaps with links.

## Acceptance

- New module `src/audit.mjs` with no side effects: `auditStatus({ published, truth, now })`, where
  `published` is the page's `data.json` status and `truth` is `buildStatus` run on fresh GitHub
  data. Returns `{ metrics, misses }`:
  - `coverage`: items in truth that the page has, as a share (target 1).
  - `stateAccuracy`: items whose state matches (target 0.99).
  - `intentCoverage`: items in `now` with a plan line, separately for tasks and sessions.
  - `freshnessLagMinutes`: `now` minus the page's `generatedAt`.
  - `ghosts`: items the page shows in `now` that truth shows as stopped or open.
  - `silentGaps`: items in `now` with no update for more than 10 minutes.
  - `misses`: one row per failing item, with its key, what the page says, what GitHub says and a link.
- New command `swarm board --audit [--json]` fetches both and prints the metrics and misses; it exits
  non-zero when a target is missed.
- `docs/` describes the scheduled workflow a maintainer adds: run the audit every 30 minutes, keep one
  issue "Observability audit failing" updated with the misses, close it on the next pass.
  (Agents cannot change workflows.)
