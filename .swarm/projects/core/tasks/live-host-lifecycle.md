---
title: "Make every supported host own its heartbeat and shutdown"
outcome: "Contributors can leave long checks running without asking a model to remember a timer"
feature: "Live activity · Phase 2"
size: "L"
status: "draft"
verify: ["node --test .swarm/projects/core/tasks/live-host-lifecycle.test.mjs"]
paths: ["src/session.mjs", "src/presence.mjs", "src/mcp.mjs", "src/review.mjs", "src/worker.mjs", "src/cli.mjs", "docs/ACTIVITY.md", "test/live-host-lifecycle.test.mjs"]
after: ["live-agent-roles", "live-event-journal"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 2

Adopt the journal in each host. Reconcile auto-presence with the PRD privacy limits. Use one reporter per session, one parent for nested launches, explicit idle/waiting states and bounded watcher lifetime. Preserve legacy manual operation where no watcher is available. Document remaining host gaps.

## Acceptance

- Exercise Codex and Claude, self-editing, verification, review, handoff, cancellation, crash and a restarted process. Prove a connectivity ping does not create work.
- Keep legacy intervals and claim expiry independent. A maintainer must rebuild the protected plugin, check installed CLI paths and confirm parity before enabling the new host behavior.

## Before publication

Keep in draft until a maintainer reviews the interface, paths and implementation against the pinned verification step. Check the combined implementation and plugin compatibility before enabling new host behavior.
