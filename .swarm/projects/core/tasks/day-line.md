---
title: Say in one line what your runs did in the last day
outcome: A volunteer reads one line and knows what their agent runs produced today, or what blocked them
feature: Observability
size: S
paths: ["src/history.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/day-line.test.mjs"]
---
## Goal

A scheduled run reports once and is gone. `swarm history` lists totals since the first run, so a
volunteer cannot tell what today's quota bought, and a day on which every run was blocked looks
like a day on which nothing was tried. `~/.swarm/history.jsonl` holds a line for each task an agent worked
on, each planning run (`proposed`, `found`) and each run whose agent could not start
(`setup: true`). Turn the last 24 hours of it into one line.

Other runs leave no line: one that ends before an agent is asked (no quota about to expire, no
open task, nothing that could be submitted), a review of someone else's submission, a dry run.
So a day with no line is a day with nothing on record. It does not show whether the schedule
fired or whether an agent reviewed something, and the line must not say that nothing ran.

## Acceptance

- `src/history.mjs` exports `dayLine(entries, { now = new Date(), fixes = {} } = {})`, a pure
  function that returns one line of text. `entries` are parsed history entries, oldest first.
  `fixes` maps a runner's name to its sign-in command.
- Only entries of the last 24 hours count: `ts` parses as a date, is later than `now` minus 24
  hours, and is not later than `now`. Everything below is about those entries.
- With none, the line is `Today: no run on record.`
- Counts: `submitted` is entries with status `submitted`; `proposed` is entries with status
  `proposed` or `found`; `failed` is entries with status `failed` whose `setup` is not `true`.
  The cost is what `summarizeHistory` gives as `costUsd` for those entries, written as `$` and
  two decimals, so this line and `swarm history` never disagree about the same runs.
- When `submitted + proposed` is above 0, the line is `Today: ` followed by the parts that
  apply, joined with `, `: `<n> submitted`, `<n> proposed`, `<n> failed` (each only when its
  count is above 0), then the cost. Example: `Today: 1 submitted, 1 proposed, $0.42`.
- Otherwise, when the last counted entry has `setup: true`, the line is `Today: nothing. `
  followed by the sentence `blocker({ runner, error, fix: fixes[runner] })` from
  `src/run-result.mjs` gives for that entry, with its ` Nothing submitted.` taken out. Example:
  `Today: nothing. The agent could not start: claude is signed out. Fix: claude auth login`.
- Otherwise the line is `Today: nothing submitted, <n> failed, <cost>`.
- `swarm history --today` prints that line and nothing else on stdout. `--today` takes no
  value. The command passes each runner's own `loginCommand` as `fixes`, and the help text of
  `swarm history` names `--today`.
- Add unit tests under `test/`.

## Not in this task

Work that was verified and is held until it can be submitted (`held`) is not named in the line.
Its cost is counted. Reviews and dry runs are not in the history, so neither they nor their cost
are in the line.
