---
title: Check that a task's pinned test really fails before it is published
outcome: Swarm can tell a maintainer whether a task's check fails today and passes with a trial fix, without touching their files
feature: Task proof
size: M
paths: ["src/prove.mjs","test/prove-task.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/prove-task.test.mjs"]
---
## Goal

A task is only worth offering when its pinned check fails on today's code, and it is only doable when some change makes that check pass. Today every author and reviewer copies files, applies a trial fix and reverts it by hand. Add a new module, src/prove.mjs, that does this in a temporary copy. This task adds the module only; the `swarm prove` command follows in another task.

Export `async proveTask({ root, task, patchFile, sandbox })`. `root` is a Git checkout, `task` a reference such as `core/my-task`, `patchFile` an optional path to a `git diff` patch, and `sandbox` a mode for `runVerify` in src/verify.mjs. It resolves to:

- `task`: the full reference.
- `failsToday`: true when the task's own `verify` steps ran and did not all pass on the checkout as it is. A step that timed out, or whose command could not be started (exit 126 or 127), is no proof: `false`, with an entry in `problems`.
- `passesWithPatch`: `null` without a patch, else whether the same steps all pass in a fresh copy with the patch applied.
- `proven`: `failsToday`, and with a patch also `passesWithPatch`.
- `problems`: a list of plain sentences, empty when there is nothing to report.
- `failureToday` and `failureWithPatch`: what `describeFailure` in src/verify.mjs says about each run, or `''`. The author reads there whether the test fails for the right reason.

Rules:

- The copy holds the checkout as it is on disk: edited files and new files Git does not ignore are in it, deleted and ignored files are not. A task file and test that are not committed yet can be proven.
- Run only the task's own steps, not the project's.
- Nothing under `root` changes, including its Git index. Every temporary copy is removed, also after an error.
- A patch counts only if a worker could submit it: when `checkPolicy` in src/verify.mjs objects (for example because it edits the pinned test), or when the patch does not apply, `passesWithPatch` is false and `problems` says why, naming the file.
- An unknown task, a task without `verify` steps and an unreadable `patchFile` reject with an error that names the task or the file.

Export `renderProof(result)`, the text a person reads: the task, then a line `fails today: yes` or `fails today: no`, with a patch also `passes with the patch: yes` or `no`, then each problem on its own line, and the output of a failure when a run has one. When the check already passes, say that it is not a task yet.

## Acceptance

- Pass the pinned prove-task check and the existing test suite offline.
- Add regression coverage in test/prove-task.test.mjs without changing verification rules.
