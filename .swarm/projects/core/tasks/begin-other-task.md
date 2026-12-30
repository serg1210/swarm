---
title: Say so when a session for another task is still open
outcome: An agent that asks for one task is never handed a different one and never spends its budget on it by mistake
feature: Effective loop
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/session.mjs","test/connector.test.mjs","test/begin-other-task.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/begin-other-task.test.mjs"]
---
## Goal

`beginSession()` in `src/session.mjs` (`swarm task begin` and `swarm_begin`) resumes whatever session
is still active on this machine, even when the caller names a different task. Asked for `demo/two`
while `demo/one` is open, it answers `resumed: true` with the session, clone and instructions of
`demo/one`, and nothing says the request was ignored. When `taskRef` names another task than the
active session's, return without claiming, reading the board or signalling progress:

- `session: null`, and no `resumed`, `task`, `workDir` or `instructions`;
- `unfinished: { session, task, expiresAt }`, taken from the active session;
- `message`: one text that names the active session's id and task and the task asked for, says
  that nothing was claimed, and names the exact way to end the open session: `task finish --session
  <id>` or `task abandon --session <id>` when that session's `mode` is `shell`, else `swarm_finish`
  or `swarm_abandon`.

What must not change: a call without `taskRef`, or with the active session's own task (as
`project/task` or as the bare task id, both of which `beginSession` accepts), still resumes it as
today; an expired or ended session does not count as active; the open session itself, its claim
and its clone are left as they are. One step in `test/connector.test.mjs` ("an unfinished session is
resumed") begins `demo/three` and expects `demo/two` back: change only that step to match.

## Acceptance

- Pass the pinned begin-other-task check and the existing test suite offline.
- Add regression coverage in test/begin-other-task.test.mjs without changing verification rules.
