---
title: Check in automatically, naming the branch and pull request
outcome: Work outside the task queue shows up on the page without anyone remembering to check in
feature: Observability
size: M
status: draft
paths: ["src/presence.mjs", "src/cli.mjs", "docs/**", "test/**"]
---
## Status

Draft. Ready once `core/status-model` is merged and this task has its protected test and `verify` line.

## Goal

Direct sessions only appear on issue #120 if the agent remembers AGENTS.md, and a check-in names
only the agent and phase. Make check-ins automatic and say what they are for.

## Acceptance

- `swarm presence start` and `pulse` find the current branch and its open pull request by themselves
  and include `branch`, `pr` and an optional `--note "<one line>"` checked with `cleanPlanLine`.
- New `swarm presence hook start|stop` commands, safe to call from session hooks: they never block,
  never prompt, finish within 5 seconds and do nothing outside a trusted checkout of a Swarm project.
- `docs/` gives the hook entries a maintainer adds to the plugin (`plugin/**` is protected), so every
  Claude and Codex session checks in and out on its own.
- A session with no heartbeat for 15 minutes is treated as stopped.
