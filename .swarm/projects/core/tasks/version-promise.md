---
title: Give each version a promise date fixed when it opens, and track it against the live forecast
outcome: Every version carries a promise date that never moves silently, so shipping early is a fact anyone can check
feature: "Promises"
size: M
paths: ["src/promise.mjs", "src/milestones.mjs", "src/lint.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/version-promise.test.mjs"]
---
## Goal

The forecast in `site/forecast.mjs` moves on every refresh, and the `target` field of a
milestone is read but never compared. Nothing records what was promised when a version opened,
so "shipped 5 days early" cannot be said, and a slipping date cannot be seen. Fix the 85%
forecast as the version's promise at the moment it opens. See `docs/RELEASES.md`, step 2.

The promise is computed, not stored: it is derived from an `opened` date in `project.json`
(protected, maintainer-reviewed) and from merge times in signed receipts, which never change.
Anyone can recompute it and get the same date, and nothing has to be written to the default
branch, which only accepts reviewed pull requests.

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
- A milestone in `project.json` may set `opened` (an ISO date or time when the maintainer opened
  it) and `promise` (`{ promiseAt, reason, at }`, a maintainer's recorded move). `lintRepo`
  reports `milestone "<id>": opened must be an ISO date` and
  `milestone "<id>": promise needs promiseAt, at and a reason` for malformed values.
- `roadmap(project, { state, history, promiseHistory, now })` in `src/milestones.mjs` takes an
  optional `promiseHistory`: entries built from signed receipt `ts` only (`receiptHistory`), never
  from pull request merge times, which `src/cli.mjs` reads for the latest 50 pull requests only.
  Everything about a promise below (`openedAt`, the frozen forecast, `shippedAt`) reads
  `promiseHistory` when it is given, and `history` otherwise. Both `projectSummaries` and local
  `swarm stats` in `src/cli.mjs` pass `receiptHistory(...)` as `promiseHistory`, so the page and
  the CLI give the same promise. `src/cli.mjs` is in the stricter review tier: the submission
  needs two approvals.
- `roadmap` adds `promise` to a
  milestone when all of these hold: it sets `opened`; every milestone listed before it is
  complete; and a promise can be computed. Then:
  - `openedAt` is the later of `opened` and the moment the milestone before it completed (the
    latest `mergedAt` in `history` among that milestone's task refs; ignored when there is none).
  - The promise is `freezePromise` with
    `forecast({ tasks: <this milestone's tasks, all as open>, history: <entries with mergedAt not after openedAt>, now: openedAt })`.
  - A maintainer's `promise` on the milestone is applied with `movePromise`, so the move and its
    reason are kept.
  - The milestone's `promise` is `{ ...record, shippedAt?, ...promiseStatus(...) }`, using the
    milestone's live `forecast.likely` (the `forecast` `roadmap` already returns for it), and for a complete milestone `shippedAt`, the latest
    `mergedAt` among its task refs.
  Milestones that do not qualify get no `promise` key, and everything else `roadmap` returns
  stays the same.
- Add unit tests under `test/`.
