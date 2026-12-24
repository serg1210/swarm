---
title: Show no time instead of "NaN days ago"
outcome: The page never shows "NaN days ago" next to an event
feature: First contribution
size: S
paths: ["site/pace.mjs","site/index.html","test/pace-ago-invalid.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pace-ago-invalid.test.mjs"]
---
## Goal

The page refreshes every `<time data-ago>` with `ago(minutes)` from site/pace.mjs. When an event's timestamp cannot be parsed, the minutes are NaN, and `ago` only checks for `null`, so the line reads "NaN days ago". Infinity gives "Infinity days ago". Return `null` for any value that is not a finite number, as `elapsed` in site/stream.mjs returns `''`. Keep "just now", "N min ago", "N h ago" and "N days ago" for valid values. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned pace-ago-invalid check and the existing test suite offline.
- Add regression coverage in test/pace-ago-invalid.test.mjs without changing verification rules.
