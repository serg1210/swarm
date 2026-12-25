---
title: Print new task skeletons as drafts
outcome: A half-written task is never offered to volunteers just because its file was saved and merged
feature: CLI output
size: S
after: ["new-task-blank-verify"]
paths: ["src/task-template.mjs","test/task-template.test.mjs","test/task-outcome-fields.test.mjs","test/new-task-draft.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/new-task-draft.test.mjs"]
---
## Goal

`taskTemplate` in src/task-template.mjs, which `swarm new-task` prints, writes no `status`, and a task without one is `ready`. Save the output of `swarm new-task --title "Place a road" --paths src/grid.mjs` in a project's tasks folder and `swarm lint` says OK. After the commit, `swarm first` offers it to volunteers, although its text is still "What should change, and why.". A task that `swarm import-issue` drafts starts with `status: draft` for this reason.

Write `status: draft` into the frontmatter of every skeleton. A maintainer sets it to `ready` when the goal, the acceptance and the check are written. Add no option for it, and keep the other fields, their order among themselves, the text below them and every refusal of a wrong value unchanged.

Two existing tests compare the whole frontmatter: test/task-template.test.mjs and test/task-outcome-fields.test.mjs. Add the new field to what they expect and change nothing else in them.

## Acceptance

- Pass the pinned new-task-draft check and the existing test suite offline.
- Add regression coverage in test/new-task-draft.test.mjs without changing verification rules.
