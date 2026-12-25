---
title: Call a release withdrawn only if it was available
outcome: A release that never passed its checks is shown as pending, not as withdrawn
feature: Release status
size: S
paths: ["src/delivery.mjs","test/delivery-expired-unproven.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-expired-unproven.test.mjs"]
---
## Goal

deliveryState in src/delivery.mjs looks at `verification.expiresAt` before anything else. When an evaluation has a failed scenario, or the milestone still has unfinished tasks, the state is correctly "pending" until that expiry passes and then flips to "withdrawn". `swarm stats` then prints "withdrawn" and the project page says "Public build withdrawn" for a build that was never public. Let an expired verification give "withdrawn" only when the release would otherwise be available: the milestone is complete with all its tasks and every result passed. In every other case an expired verification leaves the state "pending". An explicit `"withdrawn": true` still always gives "withdrawn", a passing release still becomes "withdrawn" at the moment of `expiresAt`, and the fields of each returned record stay the same.

## Acceptance

- Pass the pinned delivery-expired-unproven check and the existing test suite offline.
- Add regression coverage in test/delivery-expired-unproven.test.mjs without changing verification rules.
