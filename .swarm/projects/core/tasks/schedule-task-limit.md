---
title: Reject fractional task counts in donation timers
outcome: A timer can never round a fractional task limit up into extra work
feature: First contribution
size: S
paths: ["src/schedule.mjs", "test/schedule-task-limit.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/schedule-task-limit.test.mjs"]
---
## Goal

A limit of 1.5 tasks lets the run loop start a second task. Reject invalid task
counts when generating the schedule, while allowing fractional hours.

## Acceptance

- In scheduleSnippet, require maxTasks to be a positive safe integer after
  numeric conversion. Reject booleans, arrays, empty strings and null. Only a
  missing or undefined value defaults to one. Errors must name --max-tasks.
- Keep positive fractional hours and whole-number strings working on both platforms.
  Preserve the existing timer output and quoting.
- Add regression coverage in `test/schedule-task-limit.test.mjs`. Keep existing tests passing.
