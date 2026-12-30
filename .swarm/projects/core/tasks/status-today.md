---
title: Tell the host session what today's agent runs did and when the last one was
outcome: swarm_status carries what today's runs produced and the time of the last run on record
feature: Observability
status: blocked
deliveredBy: maintainer
size: S
after: "day-line"
paths: ["src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/status-today.test.mjs"]
---
## Goal

`swarm_status` is the first thing a session reads. It reports the last failure (`lastRunProblem`)
but not what the day's runs produced, nor when an agent last ran. `core/day-line` turns the
history into one line. Put that line and the time of the last recorded run into the status.

The history has a line for a task an agent worked on, a planning run and a run that was blocked
from starting. A run that ends earlier (no quota about to expire, no open task) and a review
leave none, so `lastRunAt` is not the time the schedule last fired, and an old value does not
prove that the schedule stopped.

## Acceptance

- The result of `swarm_status` gains two fields, read from `history.jsonl` in the Swarm home:
  - `today`: `dayLine(entries, { fixes })` from `src/history.mjs`, where `fixes` maps each
    runner's name to its own `loginCommand`.
  - `lastRunAt`: the `ts` of the last entry whose `ts` parses as a date, as written in the file,
    or `null` when there is none.
- Both fields are present on every call, also with an empty or missing history
  (`today: "Today: no run on record."`, `lastRunAt: null`).
- Nothing else in the result changes, and no new request or command is started to compute them.
- Add unit tests under `test/`.
