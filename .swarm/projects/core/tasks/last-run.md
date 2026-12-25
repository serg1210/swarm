---
title: Leave a mark for every run, whatever it did
outcome: swarm_status and swarm doctor say when the last run was and how it ended, also when it had nothing to do
feature: Observability
size: S
after: "status-today"
paths: ["src/last-run.mjs", "src/cli.mjs", "src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/last-run.test.mjs"]
---
## Goal

`history.jsonl` has a line for a task an agent worked on, a planning run and a run that could not
start. A run that ends before an agent is asked writes nothing: no quota about to expire, no open
task, nothing that could be submitted. The hourly timer of `swarm schedule` ends that way most of
the time, so a timer that stopped firing and a timer with nothing to do look the same: nothing new
on record. Have every run leave one small mark, so the difference can be seen.

The mark is one file that each run overwrites. It is not a history line: an hourly timer would
add 24 of those a day to a list people read.

## Acceptance

- When `swarm run` ends with a result, it writes `last-run.json` in the Swarm home:
  `{ "ts": <now, ISO 8601>, "repo": <the repository's slug, as in a history line>, "status":
  <the result's status> }`. The status is the one `swarm run --json` prints (`submitted`,
  `failed`, `setup`, `quota`, `empty`, `blocked` and the others). The file is replaced whole on
  every run, written so that a reader never sees half of it.
- `swarm run --dry-run` writes no mark and leaves an existing one as it is.
- A run that ends with an error instead of a result writes no mark and fails as it does today.
- Failing to write the mark never changes a run's result or exit code.
- `src/last-run.mjs` holds the reading and the writing. Reading returns the object when the
  file holds one with a `ts` that parses as a date and a `status` that is a string, else `null`.
- The result of `swarm_status` gains `lastRun`: what the reading returns, so `{ ts, repo,
  status }` or `null`. It is present on every call. Nothing else in the result changes.
- `swarm doctor` gains one line labelled `last run`, which never fails the doctor. Its detail is
  `<ts> (<status>)`, or `none on record` when there is no mark. `swarm doctor --json` carries
  it in `checks` like every other line.
- Add unit tests under `test/`.

## Not in this task

Nothing compares the time with the clock or warns about an old mark. The skill text that tells a
host what to do with `lastRun` is protected and is not changed here.
