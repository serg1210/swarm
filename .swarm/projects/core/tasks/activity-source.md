---
title: Keep the newest valid activity when GitHub or Pages is delayed
outcome: See an honest last update time when one source stops responding
feature: Live activity
status: ready
size: S
paths: ["site/activity-source.mjs", "test/activity-source.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/activity-source.test.mjs"]
---
## Goal

Implement the following interface in `site/activity-source.mjs` for the live activity flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export activitySource(samples, now, ttl) for a single feed and epoch milliseconds. Each sample has {at, rows, source} with source pages or github. Return {sample, state} for the newest valid sample. Treat empty arrays as valid. Ignore invalid timestamps, future data, malformed rows containers and unknown sources. Prefer pages on ties.
- State is fresh when age is strictly less than ttl, otherwise stale. Return {sample:null,state:"unknown"} when no sample qualifies. Never refresh timestamps on display.
- Add regression coverage in `test/activity-source.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
