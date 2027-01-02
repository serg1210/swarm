---
title: "Accept opt-in activity events and acknowledge durable receipt"
outcome: "A contributor can see whether their latest update reached the pilot service"
feature: "Live activity · Phase 3"
size: "L"
status: "draft"
paths: ["src/activity-client.mjs", "src/activity-journal.mjs", "docs/ARCHITECTURE.md", "docs/SECURITY.md", "test/live-service-ingest.test.mjs"]
after: ["live-host-lifecycle"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 3

Before promotion, a maintainer must choose the service location, add its permitted source paths, settle retention and consent, update public disclosures and provide a local fake endpoint. Implement scoped authenticated HTTPS ingestion and idempotent acknowledgements for Swarm core. Keep the client disabled by default.

## Acceptance

- Reject mismatched sender or repository, unsupported schema, arbitrary fields and replays. Enforce rate limits, 24-hour pilot transition retention and latest heartbeat only.
- Test delivery failures, out-of-order retries, revocation, stale timestamps and opt-out. Use 30-second heartbeats and 90-second quiet expiry only on eligible pilot sessions.

## Before publication

Keep in draft. A maintainer must confirm the interface and allowed paths, pin a failing offline acceptance test beside this task, bind it in `verify` and check the passing implementation before making this ready.
