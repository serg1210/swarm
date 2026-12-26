---
title: Leave future-dated work out of “This week” in stats
outcome: One contributor's wrong clock cannot inflate the weekly count week after week
feature: Stats
size: S
paths: ["src/stats.mjs","test/stats-week-future.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stats-week-future.test.mjs"]
---
## Goal

buildStats in src/stats.mjs adds up every hour bucket newer than seven days ago for "This week", with no upper limit. A receipt signed on a computer whose clock is a year ahead is therefore counted every week until that date. The same output then contradicts itself: "This week: 1 task merged" above "Pace: No merges yet", because pace ignores future times, as docs/PACE.md says. Count only the hour buckets that start after seven days ago and no later than the `now` passed to buildStats, so the bucket of the current hour still counts. Keep the seven-day start, the totals, the pace and all wording unchanged.

## Acceptance

- Pass the pinned stats-week-future check and the existing test suite offline.
- Add regression coverage in test/stats-week-future.test.mjs without changing verification rules.
