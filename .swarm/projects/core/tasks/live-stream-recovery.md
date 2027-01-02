---
title: "Reconnect the board without duplicate or resurrected agents"
outcome: "A visitor can reconnect after an outage without seeing stale work as current"
feature: "Live activity · Phase 3"
size: "L"
status: "draft"
verify: ["node --test .swarm/projects/core/tasks/live-stream-recovery.test.mjs"]
paths: ["site/activity-stream.mjs", "site/index.html", "site/live.mjs", "site/activity-source.mjs", "site/swarm-bridge.mjs", "test/live-stream-recovery.test.mjs"]
after: ["live-service-ingest"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 3

Implement shared snapshot and Server-Sent Events with cursor recovery. Coordinate server work with the maintainer. Reconcile by session and claim with authoritative GitHub updates, verified webhooks and periodic reads. Keep GitHub-only sessions on their own cadence.

## Acceptance

- Replay duplicates, gaps, expired cursors, a delayed heartbeat after stop and a service outage. No revival by an older comment. No per-heartbeat Pages build.
- Use independent read/write switches. Demonstrate rollback without interrupting claim, submission, review or permissions.

## Before publication

Keep in draft. The pinned check exercises the local rehearsal only. A maintainer must approve the service location, consent and retention policy, grant verifier, operational limits and public disclosures before enabling any external traffic or publishing this task.
