---
title: Limit background GitHub requests when visitors share a network
outcome: Leave room for other visitors and manual checks on a shared GitHub quota
feature: Live activity
status: ready
size: S
paths: ["site/activity-budget.mjs", "test/activity-budget.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/activity-budget.test.mjs"]
---
## Goal

Implement the following interface in `site/activity-budget.mjs` for the live activity flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export canPoll({now, requests, until, hidden, fresh}). Use epoch milliseconds and a rolling hour. Allow a background request only when the tab is visible, cached data is stale, any retry time has elapsed and fewer than 12 requests have been issued in the last hour. Count each page and retry.
- Ignore timestamps exactly one hour old. Refuse malformed inputs. Do not mutate request history. This is a browser budget across feeds and tabs, not a promise about other devices.
- Add regression coverage in `test/activity-budget.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
