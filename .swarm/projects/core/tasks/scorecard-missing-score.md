---
title: Line up missing review scores in swarm stats --models
outcome: In the model scorecard, a missing score sits in its column like the numbers above it
feature: First contribution
size: S
paths: ["src/scorecard.mjs","test/scorecard-missing-score.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/scorecard-missing-score.test.mjs"]
---
## Goal

`renderScorecard` in src/scorecard.mjs prints a missing rubric score as `'  – '`. The dash sits one column left of the scores above it, and a row whose last score is missing ends with a space. Right-align the dash with the scores in each of the five rubric columns, as the `$/merged` column already does, so a row never ends in whitespace. Keep the header, the column widths, the other columns and the number format unchanged.

## Acceptance

- Pass the pinned scorecard-missing-score check and the existing test suite offline.
- Add regression coverage in test/scorecard-missing-score.test.mjs without changing verification rules.
