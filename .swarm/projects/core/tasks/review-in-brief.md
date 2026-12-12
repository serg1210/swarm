---
title: Show the review queue when there is no open coding task
outcome: See when another volunteer needs a review before starting a new task
feature: First contribution
size: S
paths: ["src/briefing.mjs", "test/review-in-brief.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/review-in-brief.test.mjs"]
---
## Goal

When all tasks are claimed, someone checking the briefing can still help by
reviewing a pending submission. Explain this without starting a run.

## Acceptance

- When there is no next task, no submission blocker and the quota decision permits
  work, sum the finishing counts for reachable chosen projects that can submit.
  If positive append one line to briefing.text, exactly "1 submission awaiting review"
  or "N submissions awaiting review". Use only positive integer counts.
- Do not count other projects, invent a task, change the existing steps or claim
  the viewer is eligible to approve. Preserve the existing text in every other state.
- Add regression coverage in `test/review-in-brief.test.mjs`. Keep existing tests passing.
