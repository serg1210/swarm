---
title: "Carry an assigned role from task setup to activity rows"
outcome: "Visitors recognize who is doing what even when the same provider runs several tasks"
feature: "Live activity · Phase 2"
size: "M"
status: "draft"
verify: ["node --test .swarm/projects/core/tasks/live-agent-roles.test.mjs"]
paths: ["src/cli.mjs", "src/mcp.mjs", "src/project.mjs", "src/session.mjs", "src/worker.mjs", "src/board/github.mjs", "site/live.mjs", "site/swarm-bridge.mjs", "site/swarm-projects.mjs", "test/live-agent-roles.test.mjs"]
after: ["live-project-feed"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 2

Add the optional PRD role enum at setup, in approved task metadata and in the signed progress record. Prefer explicit contributor choice, then approved task role. Distinguish this display field from the acceptance checks in task-role-brief. Coordinate CLI and plugin packaging with maintainers.

## Acceptance

- Round-trip all nine allowed roles and older records. Render the compact and full identity with a safe fallback and task suffix for collisions.
- Prove a role never changes identity, review privilege, claim priority or credit. Reject free text.

## Before publication

Keep in draft until a maintainer reviews the interface, paths and implementation against the pinned verification step. Check the combined implementation and plugin compatibility before enabling new host behavior.
