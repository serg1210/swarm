---
title: Catch milestone target dates that do not exist
outcome: swarm lint reports a target such as 2026-02-30 or 12/31 instead of accepting it
feature: First contribution
size: S
paths: ["src/lint.mjs","test/lint-target-date.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-target-date.test.mjs"]
---
## Goal

`lintMilestones` in src/lint.mjs checks a milestone's `target` with `Date.parse`, which accepts "2026-02-30" (rolled into 2 March), "12/31" (read as 2001) and even "1". So `swarm lint` passes a target that its own message says must be "a date such as 2026-12-31". Check `target` with `isoDate`, which lint already imports for `opened`. Keep the message text, the acceptance of real dates such as 2026-12-31 and 2026-12-31T18:00:00Z, and the other milestone checks unchanged.

## Acceptance

- Pass the pinned lint-target-date check and the existing test suite offline.
- Add regression coverage in test/lint-target-date.test.mjs without changing verification rules.
