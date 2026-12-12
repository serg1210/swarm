---
title: Freeze a promise date when a version opens and track it against the live forecast
outcome: Every version carries a promise date that never moves silently, so shipping early is a fact anyone can check
feature: "Promises"
size: M
paths: ["src/promise.mjs", "src/milestones.mjs", "src/project.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/version-promise.test.mjs"]
---
## Goal

The forecast in `site/forecast.mjs` moves on every refresh, and the `target` field of a
milestone is read but never compared. Nothing records what was promised when a version opened,
so "shipped 5 days early" cannot be said, and a slipping date cannot be seen. Freeze the 85%
forecast as the version's promise when it opens, store it where no contribution can change it,
and compare it with the forecast or the ship time. See `docs/RELEASES.md`, step 2.

## Acceptance

- New module `src/promise.mjs` exporting pure functions. Times are ISO strings; hours are
  numbers.
  - `freezePromise({ id, openedAt, forecast, effortHours })` returns
    `{ id, openedAt, promiseAt, basis, moves: [] }`. When `forecast.conservative` is a finite
    number of at least 0, `promiseAt` is `openedAt` plus that many hours and `basis` is
    `"forecast"`. Otherwise, when `effortHours` is a finite number of at least 0, it is used and
    `basis` is `"effort"`. Otherwise the function returns `null`. `openedAt` and `promiseAt` are
    returned as `toISOString()` text.
  - `promiseStatus({ promiseAt, likelyHours, shippedAt, now })` returns
    `{ status, marginHours }`, where `marginHours` is how many hours `promiseAt` falls after the
    ship time (when `shippedAt` is set) or after `now + likelyHours`. Positive means early.
    Shipped: `"early"` when the margin is more than 12, `"late"` when it is below 0, otherwise
    `"on-time"`. Not shipped: `"ahead"` when the margin is more than 12, `"on-track"` when it is
    0 to 12, `"at-risk"` when it is below 0, and `{ status: "unknown", marginHours: null }` when
    `likelyHours` is not a finite number.
  - `movePromise(record, { promiseAt, reason, at })` returns a new record with the new
    `promiseAt` and a `moves` entry `{ from, to, reason, at }` appended; the input is not
    changed. A missing or blank `reason` throws a `TypeError`: a promise never moves silently.
  - `promisesKept(records)` returns `{ kept, shipped }` over records with a `shippedAt`; a record
    is kept when `shippedAt` is not after `promiseAt`.
- `.swarm/versions/**` joins `ALWAYS_PROTECTED` in `src/project.mjs`, so no contribution can
  write or change a promise.
- `roadmap(project, { state, history, now, promises })` in `src/milestones.mjs` accepts an
  optional `promises` object keyed by milestone id. A milestone with a record gets
  `promise: { ...record, ...promiseStatus(...) }`, using the milestone's `forecast.likely` and,
  for a complete milestone, the record's `shippedAt`. Milestones without a record get no
  `promise` key. Everything else `roadmap` returns stays the same.
- `swarm sync` (maintainers) writes `.swarm/versions/<project>/<milestone>.json` for each
  project's current milestone that has no record yet, using `freezePromise` with the roadmap's
  forecast, and adds `shippedAt` to the record of a milestone that has just completed. It reads
  existing records and passes them to `roadmap` wherever the CLI builds one.
- Add unit tests under `test/`.
