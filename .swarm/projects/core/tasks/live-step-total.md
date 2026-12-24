---
title: Hide a step count that is past its total
outcome: The live board never shows "step 7 of 5" for a working agent
feature: First contribution
size: S
paths: ["site/live.mjs","site/index.html","test/live-step-total.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/live-step-total.test.mjs"]
---
## Goal

`liveFeed` in site/live.mjs checks a progress comment's `step` and `total` one at a time, so a comment with step 7 and total 5 reaches the page and the agent line reads "step 7 of 5". When the step is greater than the total, return `null` for both, so the line shows no counter. Keep valid counts such as 3 of 5 and 5 of 5, the other fields and the filtering of comments unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned live-step-total check and the existing test suite offline.
- Add regression coverage in test/live-step-total.test.mjs without changing verification rules.
