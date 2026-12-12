# Development pace

Pace says how fast a project is moving, in counts of merged tasks. The project page
and `swarm stats` both compute it with one pure module, `site/pace.mjs` (the CLI
re-exports it from `src/pace.mjs`), so they always show the same numbers and words.
The forecast, which says when a version will ship, is separate: see
[FORECAST.md](FORECAST.md).

## What is counted

A task counts once, at the earliest time it was merged. Merge times in the future
and times that cannot be read are ignored. Every window ends at the same `now`,
which is read once for each render.

- **hour**, **day**, **total**: tasks merged in the last 60 minutes, in the last
  24 hours, and since launch. **since** is the time of the first merge.
- **last merge**: whole minutes since the most recent merge, written as
  `just now`, `12 min ago`, `5 h ago` or `3 days ago`.
- **hours**: 24 counts, one for each 60-minute slice ending at `now`, oldest first.
  The page draws them as a strip of bars.
- **hours in a row**: how many slices in a row have at least one merge, counting
  back from the newest. If the newest hour has no merge yet, the count starts at the
  hour before, so a streak does not end just because a new hour began.
- **best hour**: the most merges within any 60 minutes, measured from each merge.
- **claim to merge**: the median time from claim to merge, in hours, for merges
  that have a claim time.
- **agents**: how many different authors merged work in the last 24 hours.

The summary line reads, for example, `2 merged in the last hour, 4 in 24 hours,
7 since launch`. When nothing merged in the last hour it starts with
`last merge 3 h ago` instead. A part is left out when it would repeat the number
before it, so on launch day the line is just `3 merged in the last hour`.

## Why rolling windows

Calendar windows such as "today" or "this week" begin at the reader's local
midnight or Monday. Two readers in different time zones would see different
numbers, and the CLI, which counted the last 7 days, disagreed with the page.
A window that ends at `now` and is measured in hours is the same everywhere.

## Why no long averages or trend verdicts

Each count only grows as work lands. A project launched this morning with three
merges in the last hour shows exactly that, and it is a true sign of life. An
average over weeks, or a verdict such as "slowing", would make a new project look
weak only because it is new, and would hide a burst of work behind old quiet
periods. Readers can compare the counts themselves.

## Why spend is not pace

Quota spent tells you that agents ran, not that work landed: a run can fail, be
rejected or be repeated. The page still shows spend, under its own name
(`quota used today`), and never calls it pace.
