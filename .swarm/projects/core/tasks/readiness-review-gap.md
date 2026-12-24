---
title: List the tasks that need another reviewer
outcome: Maintainers can see which starter tasks a reviewer shortage blocks
feature: Volunteer pilot
size: S
status: ready
paths: ["src/readiness.mjs", "test/readiness-review-gap.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/readiness-review-gap.test.mjs"]
---
## Goal

A project can have enough tasks for the pilot but too few reviewers for specific paths. The current report gives only an overall warning.

## Acceptance

- Return reviewGaps in readiness JSON, an array in task order with {ref, required} for each eligible small task whose quorum exceeds the declared reviewer count. Start with an empty array, including on invalid checkouts.
- Render each gap as a separate line including the task reference and required reviewer count. Keep starters, blockers, evidence and localPass unchanged.
- Reuse the current quorum computation. Do not execute project code or contact reviewers.
- Add regression coverage in test/readiness-review-gap.test.mjs.
- Keep existing tests passing. Use offline fixtures only.
