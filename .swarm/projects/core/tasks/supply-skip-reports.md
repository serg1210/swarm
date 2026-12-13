---
title: Keep pilot reports and project proposals out of starter suggestions
outcome: Maintainers see work candidates without mistaking a pilot report for a task
feature: Volunteer pilot
size: S
status: ready
paths: ["src/starter-replenish.mjs", "test/supply-skip-reports.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/supply-skip-reports.test.mjs"]
---
## Goal

A public proposal or volunteer report may be labelled help wanted. The supply command currently recommends those issues for import.

## Acceptance

- In starterCandidates, skip titles beginning with [pilot] or [project] after optional whitespace. Ignore case.
- Keep genuine issues containing these words later in their title. Skip excluded titles before applying the limit.
- Preserve existing filters for assignments, state, duplicates, labels and Swarm task logs.
- Add regression coverage in test/supply-skip-reports.test.mjs.
- Keep existing tests passing. Use offline fixtures only.
