---
title: Score every review on a rubric and keep a scorecard per model
outcome: Maintainers see how good each contribution is, and which models do good work for the project
size: M
paths: ["src/review.mjs", "src/scorecard.mjs", "src/stats.mjs", "src/cli.mjs", "src/mcp.mjs", "src/board/github.mjs", "docs/**", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/review-scorecard.test.mjs"]
---
## Goal

Machine checks cannot judge whether code is well designed or idiomatic. An independent reviewer
model can, but today it only says approve or reject. Make the review scored, and turn reviews and
merges into a scorecard per model, so "how likely is this contribution to be good" has an answer
based on track record.

## Acceptance

- The reviewer is asked to end with a `## Scores` section: one line each for `correctness`,
  `conventions` (fits this repository's style and structure), `current-practice` (current,
  non-deprecated APIs and idioms for the language and library versions in use), `tests` and
  `dependencies`, scored 1 to 5, then `merge-as-is: yes` or `no`.
- `parseRubric(text)` in `src/review.mjs` returns
  `{ scores: { correctness, conventions, currentPractice, tests, dependencies }, mergeAsIs }`.
  It accepts `name: 4`, `name - 4/5` and `**name**: 4`, any case; scores outside 1 to 5 or
  missing make that score `null`; it returns `null` when no score at all is found.
- The signed review document carries `rubric`, and the review comment shows the scores in one line.
- New module `src/scorecard.mjs` exporting `modelScorecard({ receipts, reviews, pulls })`, returning
  one row per author model (from `receipt.report.model`, else `receipt.agent.model`):
  `{ model, submitted, merged, rejected, mergeRate, avgAttempts, costPerMerged, rubric }`, where
  `rubric` averages each score over the model's reviewed submissions (to two decimals, `null` when
  none) and rows are sorted by `merged`, then `mergeRate`, descending.
  - `receipts`: `{ task, work, attempts, usage: { costUsd }, report?, agent }`
  - `reviews`: `{ work, verdict, rubric }`
  - `pulls`: `{ work, merged: boolean, closed: boolean }`
  A pull request that is closed without merging counts as rejected.
- `swarm stats --models` prints the scorecard, and `swarm_stats` includes it as `models`.
