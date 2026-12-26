---
title: Offer the next task once a visitor's pull request is open
outcome: After a finished run, one click in the same panel shows another open task
feature: One-click start
size: S
after: ["connect-names-needs"]
paths: ["site/project-list.mjs","site/index.html","test/next-task-after-pr.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/next-task-after-pr.test.mjs"]
---
## Goal

A computer connected with `swarm connect --runner <name>` can start one task after another, but the panel the visitor started from stops at the first one. Once the run has opened its pull request, `join` in site/project-list.mjs shows only the task's name and the status line with the links. There is nothing to press: the visitor has to open the Tasks tab and find another task there, and pressing Contribute again returns to the finished one.

When `result.state` is `submitted`, `verified` or `merged` and the project has another open task (`state` `o`, not the one just worked on), add a button "Choose another task" below the task's name. Give it the id `reset-pick`: the page already handles that button and opens the Contribute panel on an open task, which a connected computer can then start. It only shows the task. Starting still takes a click on "Agree and start this task".

Show no such button while a run is waiting, unconfirmed or running, after a pull request was closed without merging (its task is open again, so the button could lead back to it), when no other task is open, or when the project's data is unavailable. The `stopped` and retryable states, the "Use any open task" button and every other view stay unchanged. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned next-task-after-pr check and the existing test suite offline.
- Add regression coverage in test/next-task-after-pr.test.mjs without changing verification rules.
