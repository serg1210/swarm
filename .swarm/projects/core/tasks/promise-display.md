---
title: Show each version's promise next to its live forecast, and how many promises a project kept
outcome: Volunteers see "Promised Dec 19 · likely Dec 15 (4 days early)" and know their quota pulled the date in
feature: "Promises"
status: blocked
size: M
paths: ["site/promise.mjs", "src/promise-line.mjs", "site/project-list.mjs", "site/index.html", "src/stats.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/promise-display.test.mjs"]
---

Blocked until `core/version-promise` is merged: it reads the `promise` that task adds.
## Goal

A version card and `swarm stats` show a moving forecast ("likely in about 8 hours") with no
fixed point to compare it with. Once a version has a promise (see `version-promise`), show the
promise beside the forecast, and after shipping, by how much the swarm beat or missed it. Keep
the text in one pure module shared by the page and the CLI, the way `site/forecast.mjs` is
shared. See `docs/RELEASES.md`, steps 3 and 5.

## Acceptance

- New `site/promise.mjs`, plain JavaScript with no imports, exporting:
  - `dayText(iso)`: the UTC month and day, such as `Dec 19`. Months are `Jan` to `Dec`.
  - `marginText(hours)`: `on time` when the absolute value is under 12; otherwise
    `<n> days early` for positive and `<n> days late` for negative hours, where `n` is the
    absolute hours divided by 24, rounded, and at least 1; `1 day early` and `1 day late` in the
    singular.
  - `promiseLine({ promiseAt, likelyAt, shippedAt })`: `null` without `promiseAt`. Shipped:
    `Shipped <day of shippedAt>, <margin>`, the margin measured from `shippedAt` to
    `promiseAt`. Not shipped with `likelyAt`: `Promised <day> · likely <day> (<margin>)`, the
    margin measured from `likelyAt` to `promiseAt`. Without `likelyAt`:
    `Promised <day> · no pace yet`. The separator is ` · ` (a middle dot with a space on each
    side).
  - `keptText({ kept, shipped })`: `promises kept: <kept> of <shipped>`, or `null` when
    `shipped` is 0.
- New `src/promise-line.mjs` re-exports those four functions from `../site/promise.mjs`.
- `renderStats` in `src/stats.mjs`: when a project's `milestone.promise` is present, add
  `promiseLine(milestone.promise)` on its own line under the milestone's lines, indented like
  them. When the project has `promises` (`{ kept, shipped }`) and `keptText` is not null, add it
  on the same indented line style. `statsHtml` shows the same two lines as `<p class="m">`.
- `projectSummaries` in `src/cli.mjs` passes the current milestone's `promise` through on
  `milestone`, with `likelyAt` set to now plus `forecast.likely` hours, so the page and
  `swarm stats` receive it. `src/cli.mjs` is in the stricter review tier: the submission needs
  two approvals.
- `site/project-list.mjs` (the module `site/index.html` renders; `site/cards.mjs` `projectCard`
  is no longer shown): where it prints a version's forecast with `forecastText`, a version with a
  `promise` shows ` · <promiseLine>` after it; a shipped version shows its margin. Values are
  HTML-escaped. The page gets `promise` from the published site data: `roadmap` adds it to each
  milestone, and `liveProject` in `site/cards.mjs` keeps it through `...ms`. The browser
  recomputes the forecast, so `project-list.mjs` sets `likelyAt` itself from the version's live
  `forecast.likely` hours at render time.
- `site/project-list.mjs` imports `./promise.mjs`, and `site/index.html` lists it in the import
  map with a content hash, as `test/site-modules.test.mjs` asks.
- Add unit tests under `test/`.
