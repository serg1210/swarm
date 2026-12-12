---
title: Isolate claims, pull requests and receipts by repository
outcome: A claim or merge in another repository never hides an available task here
feature: External repositories
status: ready
size: S
paths: ["site/target-activity.mjs", "test/target-activity.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/target-activity.test.mjs"]
---
## Goal

Implement the following interface in `site/target-activity.mjs` for the external repositories flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export activityFor({repo, project}, rows) returning matching rows in input order. Each normalized row has repo and ref as project/task. Match the repository case-insensitively and project and task by strict identifiers. Legacy rows missing repo are local to serg1210/swarm only.
- Skip malformed rows, wrong project prefixes and multiple slashes. Never mutate or infer ownership from a pull request number, a display name or the order of results.
- Add regression coverage in `test/target-activity.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
