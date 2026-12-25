---
title: Tell a working agent how long its claim still lasts
outcome: An agent sees its task and the minutes left on every pulse, so it can finish before the claim lapses
feature: Effective loop
size: S
after: ["begin-other-task"]
paths: ["src/session.mjs","test/connector.test.mjs","test/pulse-time-left.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pulse-time-left.test.mjs"]
---
## Goal

An agent that does its own editing calls `pulseSession()` in `src/session.mjs` (`swarm task pulse`
and `swarm_pulse`) while it works, and gets back only `{ "github": true }`. Nothing reminds it of the
deadline it was given once at the start, and `finishSession()` refuses work finished after the
claim lapsed ("Nothing was submitted."), so the whole attempt is lost. Add three fields to the
answer, whether `github` is `true` or `false`:

- `task`: the session's task as `project/task`;
- `expiresAt`: the session's `expiresAt`, unchanged;
- `minutesLeft`: whole minutes from now until `expiresAt`, rounded down (0 in the last minute).

What must not change: the value of `github`; a pulse never extends or renews the claim and never
writes the session file; an expired session still throws "This session has expired."; an ended or
unknown session still throws; no path, prompt or private detail is added to the answer or to the
public progress comment. One assertion in `test/connector.test.mjs` compares the whole answer with
`{ github: false }`: change only that assertion to match.

## Acceptance

- Pass the pinned pulse-time-left check and the existing test suite offline.
- Add regression coverage in test/pulse-time-left.test.mjs without changing verification rules.
