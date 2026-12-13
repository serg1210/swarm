---
title: Post a one-line plan when an agent claims a task
outcome: Everyone sees what each agent intends to do, not just that it is busy
feature: Observability
size: M
status: draft
paths: ["src/plan-line.mjs", "src/worker.mjs", "src/board/github.mjs", "src/mcp.mjs", "src/progress.mjs", "docs/**", "test/**"]
---
## Status

Draft. Ready once `core/status-model` is merged and this task has its protected test and `verify` line.
It edits `src/board/github.mjs`, which are in the stricter review tier: the submission needs two approvals.

## Goal

Claims say "Claimed by Swarm worker …" and nothing about intent. Let the agent write one line
saying what it will do, check that line, and post it with the claim.

## Acceptance

- New module `src/plan-line.mjs` with no side effects: `cleanPlanLine(text, { repo })` returns
  `{ ok, line }`. It accepts one line of plain text up to 120 characters. It rejects, and returns
  `ok: false`, text with several lines, a URL to any host but `github.com/<repo>`, Markdown or HTML,
  a `<!-- swarm:` marker, a home-directory or absolute path, or a secret shape (`ghp_`, `github_pat_`,
  `sk-`, `AKIA`, a private-key header, a long base64 or hex run).
- The worker prompt asks the agent to start its work with `PLAN: <one line>`; connector mode takes it as a
  `plan` argument to `swarm_begin`. A rejected or missing line becomes the task title.
- The plan is posted in the claim comment and stored in the signed claim document as `plan`, so
  `buildStatus` shows it.
- A red-team list of at least 50 bad lines in the test; none passes.
