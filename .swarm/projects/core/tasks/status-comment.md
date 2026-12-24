---
title: Keep one live status comment per run, with a heartbeat
outcome: A task issue always says the current step and when the agent last showed signs of life
feature: Observability
size: M
status: draft
after: "plan-line-claim"
paths: ["src/board/github.mjs", "src/progress.mjs", "src/worker.mjs", "docs/**", "test/**"]
---
## Status

Draft. `core/status-model` is merged. Held until `core/plan-line-claim` merges (the comment shows the plan line) and this task has its protected test and `verify` line.
It edits `src/board/github.mjs`, which is in the stricter review tier: the submission needs two approvals.

## Goal

Progress comments are throttled, so a task can show "Claimed" and then nothing for 90 minutes
(issue #157). `progress()` in `src/board/github.mjs` already keeps one signed comment per claim and
edits it in place; add the heartbeat and the ending line to that comment.

## Acceptance

- On claim, the worker posts one status comment; every later step edits that comment instead of
  adding a new one. It shows the plan line, current step, attempt, last check result (the check's
  name and pass or fail only, never its output) and a heartbeat time.
- While the agent runs, the heartbeat is renewed every 5 minutes, even when the step does not change.
  Edits are signed like other markers, and `resolveClaims` reads the newest heartbeat.
- Every ending (submitted, released, abandoned, rejected, merged) finishes the comment with one line
  saying why, from the fixed sentences in `src/progress.mjs`.
- A run that dies leaves its heartbeat to go stale; nothing else is needed for `buildStatus` to show it
  as quiet after 15 minutes.
- Only the fixed sentences and the checked plan line are ever published.
