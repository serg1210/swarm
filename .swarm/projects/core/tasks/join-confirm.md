---
title: Confirm the selected worker started using a matching GitHub signal
outcome: See the difference between opening an app, starting a task and submitting a pull request
feature: One-click contribution
status: ready
size: S
paths: ["site/join-confirm.mjs", "test/join-confirm.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/join-confirm.test.mjs"]
---
## Goal

Implement the following interface in `site/join-confirm.mjs` for the one-click contribution flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export joinState(selection, events, now) for selection {repo, ref, login, sentAt} and already validated board events {repo, ref, login, kind, at}. Times are epoch milliseconds. Match repository and login case-insensitively, exact task, and only events from sentAt through now. Use the latest matching event.
- Map claimed or progress to running, submitted to submitted and released to stopped. Otherwise return waiting for under 15 seconds and unconfirmed thereafter. Ignore blur, click, unknown events or missing login. Never claim success on timeouts.
- Add regression coverage in `test/join-confirm.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
