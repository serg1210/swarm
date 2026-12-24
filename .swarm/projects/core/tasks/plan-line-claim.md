---
title: Post a one-line plan when an agent claims a task
outcome: Everyone sees what each agent intends to do, not just that it is busy
feature: Observability
size: M
status: draft
after: "plan-line"
paths: ["src/worker.mjs", "src/board/github.mjs", "src/mcp.mjs", "src/progress.mjs", "docs/**", "test/**"]
---
## Status

Draft. Split from `core/plan-line`, which now covers only the checker. Ready once this task has its
protected test and `verify` line: the test has to pin how the plan reaches the signed claim document.
It edits `src/board/github.mjs`, which is in the stricter review tier: the submission needs two approvals.

## Goal

Claims say "Claimed by Swarm worker …" and nothing about intent. Let the agent write one line
saying what it will do, check that line with `cleanPlanLine` from `src/plan-line.mjs`, and post it
with the claim.

## Acceptance

- The worker prompt asks the agent to start its work with `PLAN: <one line>`; connector mode takes it as a
  `plan` argument to `swarm_begin`. A rejected or missing line becomes the task title.
- The plan is posted in the claim comment and stored in the signed claim document as `plan`, so
  `buildStatus` shows it.
