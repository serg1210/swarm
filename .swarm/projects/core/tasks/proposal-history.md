---
title: Resolve repeat submissions to the existing proposal
outcome: A retry, reload or second visitor can find the same pending submission
feature: Saved proposals
status: ready
size: S
paths: ["site/proposal-history.mjs", "test/proposal-history.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-history.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-history.mjs` for the saved proposals flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export proposalHistory({id, repo}, records, complete). Use normalized records from the issue feed. Filter by numeric repository id and exact canonical slug. Deduplicate by issue number. Return the oldest open record, otherwise the newest closed one, in {state, record}. Use state pending or closed.
- When there is no match return {state, record:null} with state missing for a complete read and unknown for a partial read. Preserve positive matches even during outages. Do not mutate inputs or equate closed with approved.
- Add regression coverage in `test/proposal-history.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
