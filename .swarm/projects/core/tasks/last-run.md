---
title: Leave a mark for every swarm run, whatever it did
outcome: swarm_status and swarm doctor say when swarm run last ended and how, also when it had nothing to do or failed
feature: Observability
size: S
after: "status-today"
paths: ["src/last-run.mjs", "src/cli.mjs", "src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/last-run.test.mjs"]
---
## Goal

`history.jsonl` has a line for a task an agent worked on, a planning run and a run that could not
start. A `swarm run` that ends before an agent is asked writes nothing: no quota about to expire,
no open task, nothing that could be submitted. Neither does one that stops on an error: no
network, `gh` or the agent CLI missing from the timer's `PATH`. The hourly timer of
`swarm schedule` ends in one of these ways most of the time, so a timer that stopped firing, a
timer that fails every hour and a timer with nothing to do look the same: nothing new on record.
Have every `swarm run` leave one small mark, so they can be told apart.

The mark is one file that each run overwrites. It is not a history line: an hourly timer would
add 24 of those a day to a list people read.

## Acceptance

- When `swarm run` ends, it writes `last-run.json` in the Swarm home: `{ "ts", "repo",
  "status" }` and no other key.
  - `ts` is the time the run ended, as `new Date().toISOString()` writes it.
  - `repo` is the slug `record()` puts in a history line, for the repository the run was started
    for (the first one when several are chosen).
  - `status` is the status of the run's result, the one `swarm run --json` prints: `submitted`,
    `failed`, `setup`, `quota`, `empty`, `blocked` and the others.
- A run that stops on an error has no result. It writes the mark with status `error`, and then
  fails exactly as it does today: the same message and the same exit code. `repo` is the slug
  when the run had it by then and `null` when it had not: for a repository that could not be
  read, either is right. The error's text is not written.
- The mark is written with and without `--json`: the timer runs `swarm run --only-if-expiring
  <hours> --max-tasks <n>`. Every way `swarm run` returns is covered, the early ones too (quota,
  an agent that is signed out).
- The file is replaced whole on every run, written so that a reader never sees half of it.
- `swarm run --dry-run` writes no mark and leaves an existing one as it is.
- Failing to write the mark never changes a run's result, output or exit code.
- `src/last-run.mjs` holds the reading and the writing. Reading returns the object in the file
  when it is an object with a `ts` that parses as a date and a `status` that is a string, else
  `null`.
- The result of `swarm_status` gains `lastRun`: what the reading returns, or `null`. It is
  present on every call, and nothing else in the result changes. The tool's description names
  `lastRun` in a few words, as it names `lastRunProblem`.
- `swarm doctor` gains one line labelled `last run`, which never fails the doctor. Its detail is
  `<ts> (<status>)`, or `none on record` when there is no mark. Put it right after the agent
  CLI lines: an existing test expects the identity line to stay last. `swarm doctor --json`
  carries it in `checks` like every other line.
- Add unit tests under `test/`.

## Not in this task

- Only `swarm run` leaves a mark. `swarm boost`, `swarm first`, `swarm review`,
  `swarm maintain` and a task done through the connector's own tools leave none.
- `lastRunAt` from `core/status-today` stays the time of the last history line. The two can
  differ: a run with nothing to do moves `lastRun.ts` only, and a connector task moves
  `lastRunAt` only.
- Nothing compares the time with the clock or warns about an old mark. The skill text that tells
  a host what to do with `lastRun` is protected and is not changed here.
