---
title: Find real unassigned issues when a project runs low on starter work
outcome: Maintainers receive a short list of issues they can turn into checked tasks
feature: Available work
status: ready
size: S
paths: ["src/starter-replenish.mjs", "test/starter-replenish.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/starter-replenish.test.mjs"]
---
## Goal

Implement the following interface in `src/starter-replenish.mjs` for the available work flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export starterCandidates(issues, taken, limit) for GitHub issue rows and a list of issue numbers already imported or linked to open PRs. Return unique positive issue numbers in input order up to limit. Accept open, unlocked, unassigned issues labeled good first issue or help wanted, ignoring label case.
- Exclude PRs, existing [swarm] logs, already linked numbers and malformed records. Reject invalid limits. Never turn issue text into a command or publish work automatically.
- Add regression coverage in `test/starter-replenish.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
