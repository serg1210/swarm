---
title: Say in one line what your runs did in the last day
outcome: A volunteer reads one line and knows what their quota did today, or why it did nothing
feature: Observability
size: S
paths: ["src/history.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/day-line.test.mjs"]
---
## Goal

A scheduled run reports once and is gone. `swarm history` lists totals since the first run, so a
volunteer cannot tell what today's quota bought, and a day on which every run was blocked looks
like a day with no run at all. `~/.swarm/history.jsonl` already holds what is needed: task runs,
planning runs (`proposed`, `found`) and runs whose agent could not start (`setup: true`). Turn the
last 24 hours of it into one line.

## Acceptance

- `src/history.mjs` exports `dayLine(entries, { now = new Date(), fixes = {} } = {})`, a pure
  function that returns one line of text. `entries` are parsed history entries, oldest first.
  `fixes` maps a runner's name to its sign-in command.
- Only entries of the last 24 hours count: `ts` parses as a date, is later than `now` minus 24
  hours, and is not later than `now`. Everything below is about those entries.
- With none, the line is `Today: no run.`
- Counts: `submitted` is entries with status `submitted`; `proposed` is entries with status
  `proposed` or `found`; `failed` is entries with status `failed` whose `setup` is not `true`.
  The cost is the sum of every finite `usage.costUsd`, written as `$` and two decimals.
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
