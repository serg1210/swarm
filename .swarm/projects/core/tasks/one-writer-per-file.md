---
title: Hold back a task while another one is changing the same file
outcome: A project can stop two agents from doing work that will conflict, so no finished attempt is thrown away
feature: Effective loop
size: M
status: blocked
deliveredBy: maintainer
paths: ["src/worker.mjs","src/cli.mjs","docs/ARCHITECTURE.md","test/one-writer-per-file.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/one-writer-per-file.test.mjs"]
---
## Goal

`openTasks()` in `src/worker.mjs` offers two tasks whose `paths` both name `src/a.mjs` at the same
time. Both agents work, one merges, and the maintainer pass closes the other as conflicting: a
signed submission cannot be rebased, so that whole attempt is lost. Let a project prevent this in its
manifest: `"limits": { "exclusivePaths": ["src/**"] }`, a list of globs read with `matchesAny()`. A
row that would be `open` becomes `{ state: 'waiting', waitsFor: { task, path } }` when its task and
another unfinished task of the same repository both list the same literal path, that path matches
`exclusivePaths` of the row's own project, and the other task has a live claim or an open submission
(an entry in `claims`). `waitsFor.task` is the other task's ref and `waitsFor.path` the shared path.
Look at every project passed in, also when `projectId` or `taskRef` narrows the rows returned.

Only literal paths count: an entry containing `*`, `?` or `{`, or ending in `/`, never makes a task
wait. A claim left on a finished task holds nothing. The task that holds the claim stays `claimed`,
and a waiting task is `open` again once the other has no entry in `claims`.

In `swarm tasks` (`src/cli.mjs`), print under a project's list one line per waiting task that names that task, the task it waits for and the shared path, next to the existing notes for `stuck` and `unpublished`.
Describe the setting under "Coordination rules" in `docs/ARCHITECTURE.md`.

What must not change: without a non-empty `exclusivePaths` list every row is exactly what it is
today; every other state wins over `waiting`; `swarm tasks --json` shows `waiting` as the row's `state` and gets no new field; claims, reviews and merging are untouched; no project manifest is edited.

## Acceptance

- Pass the pinned one-writer-per-file check and the existing test suite offline.
- Add regression coverage in test/one-writer-per-file.test.mjs without changing verification rules.
