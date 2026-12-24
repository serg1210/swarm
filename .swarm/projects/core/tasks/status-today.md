---
title: Tell the host session what today's runs did and when the last one was
outcome: Opening Claude shows what your quota did today, and a schedule that stopped running is noticed
feature: Observability
size: S
after: "day-line"
paths: ["src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/status-today.test.mjs"]
---
## Goal

`swarm_status` is the first thing a session reads. It reports the last failure (`lastRunProblem`)
but not what the day's runs produced, and it cannot show that no run happened at all: a schedule
that silently stopped looks the same as a quiet day. `core/day-line` turns the history into one
line. Put that line and the time of the last run into the status.

## Acceptance

- The result of `swarm_status` gains two fields, read from `history.jsonl` in the Swarm home:
  - `today`: `dayLine(entries, { fixes })` from `src/history.mjs`, where `fixes` maps each
    runner's name to its own `loginCommand`.
  - `lastRunAt`: the `ts` of the last entry whose `ts` parses as a date, as written in the file,
    or `null` when there is none.
- Both fields are present on every call, also with an empty or missing history
  (`today: "Today: no run."`, `lastRunAt: null`).
- Nothing else in the result changes, and no new request or command is started to compute them.
- Add unit tests under `test/`.
