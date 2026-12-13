---
title: One standard measure of development pace, shown the same way on the page and in swarm stats
outcome: Anyone who opens Swarm sees work landing right now, from the first merge on
size: L
paths: ["site/pace.mjs", "site/project-list.mjs", "site/index.html", "src/pace.mjs", "src/stats.mjs", "test/**", "docs/**"]
verify: ["node --test .swarm/projects/core/tasks/pace-metric.test.mjs"]
---
## Goal

Swarm knows when every task was merged, but never turns that into one clear, lively measure of
how fast a project is moving:

- On the page, "pace" means money: the Quota column and the Overview tab show `$x per week at
  current pace`, and the bottom bar says `On pace for $x today`. Spend is not progress.
- `swarm stats` counts the last 7 days, while the page counts from the visitor's local midnight
  and Monday, so they disagree and depend on the reader's time zone.

Show pace as counts that only grow and that look alive from the day a project launches: what
landed in the last hour, in 24 hours and since launch, how long ago the last merge was, how many
hours in a row work has landed, and the best hour so far. No averages over long windows, no
verdicts on the trend: a new project must never look weak because it is new. Compute it with one
pure module shared by the page and the CLI (the way `site/forecast.mjs` is shared). Keep spend,
under its own name.

## The measure

Windows are rolling and end at one `now` per render, so every reader sees the same numbers. A
merge counts once per task, at its earliest time (use `completions` from `site/forecast.mjs`).
Future and invalid times are ignored.

- **hour**, **day**, **total**: tasks merged in the last 60 minutes, the last 24 hours, and ever.
  **since**: the first merge time as ISO text, or `null`.
- **lastMinutes**: whole minutes since the latest merge, or `null`. **lastText**: `ago(lastMinutes)`.
- **hours**: 24 numbers, tasks merged in each 60-minute slice ending at `now`, oldest first, so
  the last one equals `hour`.
- **streakHours**: consecutive slices with at least one merge, counted back from the newest
  slice, or from the one before it when the newest is still empty; 0 when both are empty.
- **bestHour**: the most merges in any 60 minutes, counting from each merge.
- **leadHours**: median claim-to-merge time in hours over merges that have a `claimedAt`, rounded
  to one decimal, or `null`. **agentsToday**: different non-empty `who` values in the last 24 hours.

## Acceptance

- New `site/pace.mjs`, with no imports other than `./forecast.mjs`:
  - `ago(minutes)`: `null` for `null`; `just now` under 1; `<m> min ago` under 60; `<h> h ago`
    (whole hours) under 48 hours; otherwise `<d> days ago` (whole days).
  - `pace({ history, now })` takes the same history entries as `forecast`
    (`{ ref, size, mergedAt, claimedAt?, who? }`) and returns exactly `{ hour, day, total, since,
    lastMinutes, lastText, hours, streakHours, bestHour, leadHours, agentsToday, text }`.
  - `text` is `No merges yet` when nothing was ever merged. Otherwise it starts with
    `<hour> merged in the last hour`, or `last merge <lastText>` when `hour` is 0; then adds
    `, <day> in 24 hours` when `day` is larger than `hour`; then `, <total> since launch` when
    `total` is larger than `day`. Examples: `3 merged in the last hour` on launch day,
    `2 merged in the last hour, 4 in 24 hours, 7 since launch`.
- `src/pace.mjs` re-exports `pace` and `ago` from `../site/pace.mjs`, so Node and the browser run
  the same code.
- `site/project-list.mjs` (the module the page renders; `site/cards.mjs` keeps `liveProject` and
  is otherwise left alone):
  - In `projectCard`, under the one-line description, a pace line shows
    `<b>H</b> merged in the last hour` when H is above zero or else `last merge <b>X</b>` with
    `lastText`, then `<b>D</b> in 24 hours` and `<b>T</b> since launch` under the same rules as
    `text`, then `<b>S</b> hours in a row` when the streak is 3 or more. No pace line when
    `p.pace` is missing or nothing was ever merged.
  - The Quota column and the `quota` sort key read spend from a new `p.spend` (`{ day, week }`)
    as `p.spend.week`, shown as dollars as today. Nothing on the page says "on pace" or "at current
    pace" about money, and no trend words appear.
  - New exported `paceStrip(hours)`: one `<i>` bar per hour (24 in all) with heights relative to
    the busiest hour, inside an element with `role="img"` and an `aria-label` that says
    `last 24 hours` and lists the counts. All zeros still draws 24 bars.
  - The Overview tab's facts replace the Quota row with `Pace: <text>` and a
    `Quota used: $<day> today · $<week> this week` row, followed by `paceStrip(hours)`,
    `Best hour: <bestHour> merged`, `<agentsToday> agents merged work in 24 hours` when above
    zero, and `Claim to merge: about <leadHours> hours` when known.
- `site/index.html`:
  - Imports `pace` from `./pace.mjs` and computes each project's pace from the same history the
    forecast gets from `liveProject` (expose it from `liveProject` if needed), with one `now`.
    Carry the author (`who`) into that history where the pull request or receipt has it.
  - The spend it computes today moves to `p.spend`; `p.pace` becomes the development pace.
  - The bottom bar reads `Best hour: <bestHour> merged`, or `<S> hours in a row` when the overall
    streak is 3 or more, using the pace of all projects' history together. The quota help text
    describes weekly spend without calling it pace.
  - A row's `last merge` time keeps counting up between refreshes, the way the activity feed's
    times do.
  - One sentence near the project list says what the counts are: tasks merged in the last hour,
    in 24 hours and since launch, the same for every reader.
  - Update the module versions in the import map as the existing site test asks.
- `src/stats.mjs`:
  - `buildStats` adds `pace` to each project, computed from that project's `history`
    (`swarm site-data` and `projectSummaries` already provide it), and a top-level `pace` over
    all projects' history together. The existing weekly count stays as it is.
  - `renderStats` adds `Pace: <text>` right after the `This week` line, and, for each project,
    `Pace: <text>` on its own line under the project's bar, indented like the forecast lines.
  - `statsHtml` shows the same project lines.
- New `docs/PACE.md`: the definitions above in plain words, why the windows are rolling, why the
  measure has no long averages or trend verdicts (a new project must look as alive as it is), and
  why spend is not pace. Link it from `docs/FORECAST.md`.
- Update the existing tests that pin the exact shape or text of stats and the page:
  `test/stats-command.test.mjs`, `test/milestones.test.mjs`, `test/forecast.test.mjs`,
  `test/project-list.test.mjs` and the site module version test. Do not weaken what they check about other fields.
- Do not change anything under `plugin/`.
