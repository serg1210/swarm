---
title: Let swarm lint accept a blank size or verify, and name a step's missing field
outcome: swarm lint passes every task the loader accepts, and says which field a verify step is missing
size: S
status: ready
paths: ["src/lint.mjs", "test/lint-blank-fields.test.mjs", "test/lint-task-fields.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-blank-fields.test.mjs"]
---
## Goal

Three lint nits reported in https://github.com/serg1210/swarm/issues/228 (P3) are still on main.
They are all in the task checks near the end of `lintTask` in `src/lint.mjs`.

1. A task with `size:` or `verify:` left blank, or set to `null`, is reported ("size "" must be S,
   M or L", "verify must be a list of commands or { name, run } steps"). `loadTasks` in
   `src/project.mjs` accepts both: a blank size becomes `M` and a blank verify adds no steps.
   Lint should accept what the loader accepts.
2. A verify step object with no `name` or no `run` gets "verify[0] must be a command or a
   { name, run } step", which does not say what is missing. The manifest check a few lines up
   already says `verify[0] is missing "run"`.
3. The comment above the size check says the loader reads size "as-is". It defaults a missing
   size to `M`.

## Acceptance

- `size:` with no value and `size: null` give no problem. A wrong value such as `s` or `XL` is
  still reported.
- `verify:` with no value and `verify: null` give no problem. A string, or a list entry that is
  neither a command nor an object (`42`, `""`, `[]`, `null`), is still reported with today's text.
- A step object whose `name` is missing or blank gives exactly `verify[<i>] is missing "name"`;
  one whose `run` is missing or blank gives exactly `verify[<i>] is missing "run"`; one with
  neither gives both.
- Correct the comment.
- Add regression coverage in `test/lint-blank-fields.test.mjs`. `test/lint-task-fields.test.mjs`
  pins the old text for its `norun` and `noname` cases: update those two expectations and nothing
  else there. The delivered check `.swarm/projects/core/tasks/lint-task-fields.test.mjs` must keep
  passing unchanged.
