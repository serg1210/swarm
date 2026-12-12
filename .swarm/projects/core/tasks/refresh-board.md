---
title: Keep live activity usable when several visitors share one IP address
outcome: Visitors see recent activity, an honest last update time and automatic recovery after throttling
feature: Live activity
status: blocked
size: M
paths: ["site/refresh-board.mjs", "site/activity.mjs", "site/live.mjs", "site/stream.mjs", "docs/LAUNCH.md", "site/index.html", "test/refresh-board.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/refresh-board.test.mjs"]
---
## Goal

The current site can consume most of the anonymous API budget in a single browser. Reuse #145 when available. Coordinate its protected workflow changes with a maintainer. Preserve the live animation in #142.

## Prerequisites

Merge `core/activity-budget`, `core/activity-source` before enabling this task.

## Acceptance

- Export nextRead(samples, policy, ttl) using activitySource and canPoll. Return {state, poll} where fresh data always suppresses fallback calls. Retain the original feed timestamp after errors.
- Use the shared Pages snapshot before client requests. Budget every fallback page and retry across tabs. Respect Retry-After and reset times, including 403 and 429. Keep PR and agent freshness separate. Expire stopped agents. Never animate stale data as active.
- Add simulated-clock tests for two tabs, snapshot outages, pagination cutoffs, hidden tabs and recovery. Document deployment evidence needed from #145 or equivalent. No changes to workflows, secrets or branch protection.
- Keep the current layout, keyboard controls and reduced motion support. Update the import map for all changed page modules using the first 12 hex digits of their SHA-256 hash. Keep `test/site-modules.test.mjs` passing.
- Add regression coverage in `test/refresh-board.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
