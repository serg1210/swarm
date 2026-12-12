---
title: Catch ready tasks that give the worker no editable path
outcome: Catch impossible tasks before volunteers spend quota
feature: First contribution
size: S
paths: ["src/lint.mjs", "test/lint-empty-paths.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-empty-paths.test.mjs"]
---
## Goal

A generated task can retain an empty paths array. A worker can claim it, but any
edit fails policy. Report bad paths when a maintainer lints the repository.

## Acceptance

- For ready tasks including the default status, flag an explicit empty paths array,
  a non-array value, or any entry that is blank or not a string.
- Name the task file and mention paths. A missing paths key inherits the project
  default. Permit an empty array on a draft or blocked task. Keep protected path checks.
- Add regression coverage in `test/lint-empty-paths.test.mjs`. Keep existing tests passing.
