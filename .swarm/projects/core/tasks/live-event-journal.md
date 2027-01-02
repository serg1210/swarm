---
title: "Record ordered transitions before each unit of work"
outcome: "An outage no longer erases start, failed checks or the end of a run"
feature: "Live activity · Phase 2"
size: "L"
status: "draft"
verify: ["node --test .swarm/projects/core/tasks/live-event-journal.test.mjs"]
paths: ["src/activity-journal.mjs", "src/progress.mjs", "src/worker.mjs", "src/board/github.mjs", "test/live-event-journal.test.mjs"]
after: ["live-agent-roles"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 2

Build the bounded local journal described in Phase 2. Reconcile the existing status-comment draft before publishing. Record authorized start after claim and before invocation, every phase/check change, handoff and terminal event. Keep GitHub writes asynchronous and one comment per claim. Use a per-session sequence, distinguish public IDs from local credentials and coalesce redundant heartbeats.

## Acceptance

- Use fake clocks and a failing transport to verify the one-second failure and release case, restart, bounded retries, terminal precedence and observable dropped/expired records.
- No public events on previews or unapproved runs. A reporting failure never blocks work or silently reports acceptance. Failed claims never start a worker.

## Before publication

Keep in draft until a maintainer reviews the interface, paths and implementation against the pinned verification step. Check the combined implementation and plugin compatibility before enabling new host behavior.
