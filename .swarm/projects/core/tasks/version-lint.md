---
title: Help teams plan a release they can finish in a week
outcome: Versions stay small enough to ship every few days, and a slipping version can drop its cut tasks instead of its date
feature: "Promises"
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/lint.mjs", "src/task-template.mjs", "docs/ADOPTING.md", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/version-lint.test.mjs"]
---
## Goal

A promise is kept by trimming scope, not by moving the date. That needs two things the
manifest cannot say today: which tasks a version can drop, and a limit on how big a version
gets. Small versions also mean frequent wins for volunteers. See `docs/RELEASES.md`, step 1.

## Acceptance

- A task file may set `scope: "must"` or `scope: "cut"`. No `scope` means `must`.
  `lintRepo` reports any other value as `scope "<value>" must be must or cut`.
- `lintRepo` reports a milestone that lists more than 10 tasks as
  `milestone "<id>" has <n> tasks; split it so each version ships within about a week (10 at most)`.
  Ten tasks or fewer is fine.
- `taskTemplate({ ..., scope })` in `src/task-template.mjs` accepts `scope` of `must` or `cut`
  and writes `scope: "<value>"` into the frontmatter; any other value throws a `RangeError`.
  Without `scope`, no `scope` line is written.
- Update `docs/ADOPTING.md`'s description of task fields and milestones in one sentence each.
- Add unit tests under `test/`.
