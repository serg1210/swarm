---
title: Report starter shortages and propose real work to maintainers
outcome: Maintainers can keep enough claimable tasks available across projects before inviting more volunteers
feature: Available work
status: blocked
size: M
paths: ["src/refill-queue.mjs", "src/cli.mjs", "src/pilot.mjs", "docs/LAUNCH.md", "test/refill-queue.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/refill-queue.test.mjs"]
---
## Goal

The launch audit found two open tasks and only one small starter. Give maintainers a repeatable way to prepare at least 20 small tasks across opted-in repositories and keep them available as work lands.

## Prerequisites

Merge `core/starter-count`, `core/starter-spread`, `core/starter-replenish` before enabling this task.

## Acceptance

- Export planSupply(rows, issues, taken, target=20) returning {count, shortage, repositories, suggestions, candidates}. Use the three prerequisite modules. Recommend only eligible open rows and propose at most the shortage in real issue numbers for the inspected repository. Distinguish unreachable boards from empty queues.
- Expose a read-only CLI report across approved project boards. Show the shortage, a spread of copyable previews and links to eligible source issues for maintainer review. Keep ordinary pilot output and five-slot scoring compatible. Avoid invitation, automatic imports or publication.
- Document how maintainers turn a candidate into a scoped, checked task and repeat the measurement after sync. Never count an idea, unpublished definition, duplicate, unavailable project or claimed task as supply.
- Add regression coverage in `test/refill-queue.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
