---
title: Warn when two open tasks change the same file in no set order
outcome: Before publishing, a maintainer sees which tasks would conflict and which one should wait
feature: Lint
size: S
after: ["lint-unplanned-tasks"]
paths: ["src/lint.mjs","test/lint-shared-paths.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-shared-paths.test.mjs"]
---
## Goal

Two ready tasks that both list `src/a.mjs` can be claimed at the same time. Both agents work, one merges, and the other submission is closed as conflicting. `swarm lint` says nothing about it. `overlapWarnings` in src/lint.mjs has two pair warnings that miss this case: "overlaps open task" needs a similar title or goal as well, and "builds on open task" needs one task's text to name the other.

Add a third warning to `overlapWarnings`, which `swarm lint` already prints. For each pair of ready, unfinished tasks of one project whose `paths` hold the same literal path, when neither waits for the other, report one warning on the file of the task that should wait, for example: `changes src/a.mjs, like open task core/parse: add "after: parse" so it waits for that one to merge`. Name every shared path in that one line.

- Only literal paths count, not an entry that contains `*`, `?` or `{` or ends in `/`.
- A pair is ordered when `after` leads from one task to the other, directly or through other tasks of the project, whatever their status. An `after` cycle must not hang the check.
- A pair that already gets one of the two existing warnings gets no second line.
- Following every suggestion must never create a cycle: place each task after the tasks it already waits for, break ties by id, and let the later task of the pair wait for the earlier one.

These are warnings: `lintRepo` does not report them and the exit code stays 0. Keep every existing problem and warning, and their order, unchanged.

## Acceptance

- Pass the pinned lint-shared-paths check and the existing test suite offline.
- Add regression coverage in test/lint-shared-paths.test.mjs without changing verification rules.
