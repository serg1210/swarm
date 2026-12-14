---
title: Show a full progress bar only when the work is done
outcome: A project at 98% no longer shows a finished bar in swarm stats
feature: First contribution
size: S
paths: ["src/stats.mjs","test/stats-bar-full.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stats-bar-full.test.mjs"]
---
## Goal

`bar` in src/stats.mjs rounds the done share to the nearest cell, so `swarm stats` draws a completely full bar `████████████████████` next to "98%" or "39/40", and an empty bar next to a project that has merged 1 of 50 tasks. Make the bar full only when the fraction is 1 and empty only when it is 0: any other fraction fills at least one cell and leaves at least one empty. Keep the default width of 20, the characters, the handling of NaN and out-of-range values, and the result for ordinary fractions such as 0.5 unchanged.

## Acceptance

- Pass the pinned stats-bar-full check and the existing test suite offline.
- Add regression coverage in test/stats-bar-full.test.mjs without changing verification rules.
