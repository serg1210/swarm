---
title: Show 58% when 29 of 50 equal tasks are done
outcome: A version's readiness percent never shows one point less than the work done
feature: First contribution
size: S
paths: ["src/milestones.mjs","test/milestone-percent-exact.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/milestone-percent-exact.test.mjs"]
---
## Goal

`milestoneProgress` in src/milestones.mjs computes `Math.floor((weightDone / weightTotal) * 100)`. Floating-point error makes some exact fractions land just below a whole number, so 29 of 50 equal tasks reads "57% ready" in `swarm stats`, `swarm project` and the site data, and 7 of 25 reads 27%. Compute the percent so an exact fraction gives its exact whole number, still rounding down otherwise (1 of 3 stays 33%). Keep 0% for an empty version and the other fields unchanged.

## Acceptance

- Pass the pinned milestone-percent-exact check and the existing test suite offline.
- Add regression coverage in test/milestone-percent-exact.test.mjs without changing verification rules.
