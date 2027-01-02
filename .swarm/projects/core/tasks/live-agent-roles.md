---
title: "Carry an assigned role from task setup to activity rows"
outcome: "Visitors recognize who is doing what even when the same provider runs several tasks"
feature: "Live activity · Phase 2"
size: "M"
status: "draft"
paths: ["src/project.mjs", "src/session.mjs", "src/worker.mjs", "src/board/github.mjs", "site/live.mjs", "site/swarm-bridge.mjs", "site/swarm-projects.mjs", "test/live-agent-roles.test.mjs"]
after: ["live-project-feed"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 2

Add the optional PRD role enum at setup, in approved task metadata and in the signed progress record. Prefer explicit contributor choice, then approved task role. Distinguish this display field from the acceptance checks in task-role-brief. Coordinate CLI and plugin packaging with maintainers.

## Acceptance

- Round-trip all nine allowed roles and older records. Render the compact and full identity with a safe fallback and task suffix for collisions.
- Prove a role never changes identity, review privilege, claim priority or credit. Reject free text.

## Before publication

Keep in draft. A maintainer must confirm the interface and allowed paths, pin a failing offline acceptance test beside this task, bind it in `verify` and check the passing implementation before making this ready.
