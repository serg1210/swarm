---
title: Show the vision and unplanned tasks in project stats
outcome: Maintainers see what a project is building toward and how many tasks sit in no milestone
feature: Vision to work
size: S
after: ["stats-week-future"]
paths: ["src/stats.mjs","test/stats-vision-gap.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stats-vision-gap.test.mjs"]
---
## Goal

`swarm stats` shows a bar per project but not what the bar leads to. The summaries passed to `buildStats` in src/stats.mjs already hold each project's `vision` and its `backlog`, the number of unfinished tasks in no milestone, and `buildStats` drops both. When every milestone is finished, as in Swarm core today, the output is a bar and "77/119": nothing says that all the remaining tasks belong to no milestone.

On each project that `buildStats` returns, keep `vision` when it is set, and keep `backlog` only for a project that has milestones and a backlog above zero. A project without them gets neither field, so the exact `swarm stats --json` output pinned in test/stats-command.test.mjs stays as it is. In `renderStats` and `statsHtml`, add a line with "Vision: " and the vision, and, for a project that has milestones and a backlog above zero, a line "42 unfinished tasks in no milestone" ("1 unfinished task in no milestone" for one). Leave out a line that has nothing to say, including the second one for a project without milestones. Show a vision as one line: replace control and hidden characters with spaces in the text output, and escape it in the HTML. Keep every existing line and its order unchanged.

## Acceptance

- Pass the pinned stats-vision-gap check and the existing test suite offline.
- Add regression coverage in test/stats-vision-gap.test.mjs without changing verification rules.
