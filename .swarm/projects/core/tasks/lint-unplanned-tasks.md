---
title: Warn about ready tasks that belong to no milestone
outcome: swarm lint shows a maintainer how much offered work is in no milestone, in one line per project
feature: Vision to work
status: blocked
deliveredBy: maintainer
size: S
after: ["lint-blank-fields"]
paths: ["src/lint.mjs","src/cli.mjs","test/lint-unplanned-tasks.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-unplanned-tasks.test.mjs"]
---
## Goal

A project lists its milestones in project.json, each with a benefit and its tasks. A task in none of them is offered to volunteers all the same, but moves no milestone forward, and `swarm lint` never mentions it. In Swarm core every ready task was in this state when this was written.

For each project with at least one milestone, make `swarm lint` print one warning when it has unfinished tasks with status `ready` that no milestone lists. The warning names .swarm/projects/<id>/project.json, gives the number, the ids of the first three in alphabetical order and how many more there are, for example "5 ready tasks are in no milestone: beta, delta, echo and 2 more", or "1 ready task is in no milestone: beta". Add the check to src/lint.mjs and show its result in the `lint` command in src/cli.mjs with the other warnings. It is a warning only: the exit code stays 0 and `lintRepo` does not report it. Say nothing for a project without milestones, and do not count finished, draft or blocked tasks. A project that cannot be loaded must not break the command. Keep every other problem and warning unchanged.

## Acceptance

- Pass the pinned lint-unplanned-tasks check and the existing test suite offline.
- Add regression coverage in test/lint-unplanned-tasks.test.mjs without changing verification rules.
