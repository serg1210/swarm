---
title: Show the tokens left to the next milestone in project stats
outcome: Maintainers and volunteers see roughly how many tokens the current milestone still needs
feature: Vision to work
size: S
after: ["stats-vision-gap"]
paths: ["src/stats.mjs","test/stats-tokens-left.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stats-tokens-left.test.mjs"]
---
## Goal

The project page shows an estimate of the tokens a milestone still needs. `swarm stats` gets the same figure and leaves it out: `projectSummaries` passes it as `milestone.effort.tokens`, and `renderStats` and `statsHtml` in src/stats.mjs never read it, so a volunteer sees a percentage and a date but not what it takes to get there. For a project with a current milestone, add a line such as "About 1,250,000 tokens left to 100%", with thousands separators, to the text and the HTML, after the line with the estimate and the milestone's benefit. The figure is an estimate from past receipts: round it to three significant digits, so 1,253,614 shows as 1,250,000. Leave the line out when the figure is missing, not a finite number, or not above zero, and for a project without a current milestone. Keep every other line and the JSON output unchanged.

## Acceptance

- Pass the pinned stats-tokens-left check and the existing test suite offline.
- Add regression coverage in test/stats-tokens-left.test.mjs without changing verification rules.
