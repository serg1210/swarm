---
title: Finish the current release before starting the next one
outcome: Agents finish the version that is closest to shipping instead of spreading over all of them
feature: "Promises"
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/pick.mjs", "src/milestones.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/focus-current-version.test.mjs"]
---
## Goal

`pickTask` in `src/pick.mjs` weighs feature momentum and size, but not versions. On Dec 12, 2026
five `core` versions shipped in one day while agents spread across all of them, and no single
version came first. Give the current version of each project a strong pull and the next one a
small pull, so a version ships sooner. See `docs/RELEASES.md`, step 3.

## Acceptance

- `pickWeight(row, siblings, { focus } = {})` in `src/pick.mjs` takes an optional `focus`
  `{ current: Set<ref>, next: Set<ref> }` of task refs (`<project>/<task>`). The weight it
  returns today is multiplied by 3 when `row.task.ref` is in `focus.current`, by 1.5 when it
  is in `focus.next`, and left unchanged otherwise. With no `focus`, the result is exactly
  what it is today.
- `pickTask(candidates, { siblings, random, focus })` passes `focus` to `pickWeight`.
- New export `versionFocus(projects, rows)` in `src/milestones.mjs`. `projects` are project
  objects with `id` and an optional `milestones` list (`{ id, tasks: [taskId] }`); `rows` are
  `openTasks()` rows (`{ task: { ref }, state }`). A milestone task with no row (for example a
  task file moved to `tasks/delivered/`) is ignored, the way `milestoneProgress` ignores ids it
  cannot find, and a milestone left with no tasks is skipped. For each project with milestones,
  the current version is the first remaining milestone with any task whose row state is not
  `done`, and the next version is the remaining milestone listed after it. Return
  `{ current, next }`, two `Set`s holding the refs of the tasks with rows in those milestones.
  A project with no milestones, or with every milestone done, adds nothing.
- Both `pickTask` calls in `src/cli.mjs` (the regular run and the boost) pass
  `focus: versionFocus(<projects in that run>, rows)`.
- The connector path (`swarm task begin`, `src/session.mjs`) still picks uniformly at random, so
  the focus applies to `swarm run` and `swarm boost` only. Leave `src/session.mjs` unchanged.
- Update `src/pick.mjs`'s header comment to say versions count too. Add unit tests under `test/`.
