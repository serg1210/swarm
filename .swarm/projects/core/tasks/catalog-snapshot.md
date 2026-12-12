---
title: Keep approved projects visible when their task data is unavailable
outcome: An accepted repository appears even before its first successful task refresh
feature: Approved listings
status: ready
size: S
paths: ["src/catalog-snapshot.mjs", "test/catalog-snapshot.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/catalog-snapshot.test.mjs"]
---
## Goal

Implement the following interface in `src/catalog-snapshot.mjs` for the approved listings flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export catalogSnapshot(entries, summaries) returning one row per approved registry entry, in order. Entries contain {repo, project, key, name}. Summaries contain {repo, id, tasks}. Match by lowercased repo and exact project id. A legacy summary with no repo belongs only to serg1210/swarm.
- Return the entry fields plus id equal to project, available and tasks. Preserve summary fields such as milestones when available. Use available false and tasks [] for missing or malformed data. Registry identity always wins. Omit unregistered summaries. Never fabricate counts or tasks.
- Add regression coverage in `test/catalog-snapshot.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
