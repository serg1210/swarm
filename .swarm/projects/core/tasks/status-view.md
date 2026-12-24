---
title: Show the Status view on the project page
outcome: Anyone answers what is in progress, waiting, left, missing and shipped in under a minute
feature: Observability
size: L
status: draft
after: "pages-full-read"
paths: ["site/status.mjs", "site/index.html", "test/**"]
---
## Status

Draft. `core/status-model` is merged. Held until `core/pages-full-read` merges (it puts `status` in `data.json`) and this task has its protected test and `verify` line.
Keeping the last good data under rate limits overlaps #153: reuse `site/refresh-board.mjs` and its
budget rather than adding a second one.

## Goal

Render the `status` in `data.json` as the first thing on the project page, and keep it fresh.

## Acceptance

- New site module `site/status.mjs` renders, in order: a summary line ("11 open PRs · 1 task in progress ·
  0 open tasks · 27 queued in #146 · updated 2 min ago"), then five sections: Now in progress, Waiting for
  you, Left to finish (grouped by milestone), Missing, Shipped in the last 24 hours.
- Each row shows title, state, agent and plan line where present, age and last update, and links to its
  issue or pull request.
- A freshness banner turns amber after 10 minutes and red after 30, with the time of the data.
- Browsers refresh from GitHub between builds, starting from `data.json`, and keep the last good data when
  rate-limited.
- Light background and dark text, in the site's current style. Works on a phone.
- Its import-map hash in `site/index.html` is updated and `test/site-modules.test.mjs` passes.
