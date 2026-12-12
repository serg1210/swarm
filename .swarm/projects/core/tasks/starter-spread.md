---
title: Distribute starter suggestions across participating projects
outcome: New volunteers discover useful work outside the busiest repository
feature: Available work
status: ready
size: S
paths: ["src/starter-spread.mjs", "test/starter-spread.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/starter-spread.test.mjs"]
---
## Goal

Implement the following interface in `src/starter-spread.mjs` for the available work flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export spreadStarters(rows, limit) for eligible open small tasks in {repo,ref} format. Group by case-insensitive repo and project prefix in ref. Return original rows round-robin, preserving first appearance of each group and order inside it. Deduplicate repository plus ref, ignore invalid entries and never change input.
- Only return up to a nonnegative integer limit. Invalid limits give []. This function suggests tasks only and must never claim them.
- Add regression coverage in `test/starter-spread.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
