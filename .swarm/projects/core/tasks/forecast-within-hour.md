---
title: Say "within the hour" only for an hour or less
outcome: A forecast of 80 minutes reads "in about 1 hour", not "within the hour"
feature: First contribution
size: S
paths: ["site/forecast.mjs","site/index.html","test/forecast-within-hour.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/forecast-within-hour.test.mjs"]
---
## Goal

`inWords` in site/forecast.mjs returns "within the hour" for anything under 1.5 hours, so a version forecast of 60 to 89 minutes promises less than an hour on the project page and in the CLI. Return "within the hour" only up to and including 1 hour, and "in about 1 hour" from just over 1 hour to under 1.5 hours. Keep "now", "in about N hours" from 1.5 hours, the days and weeks wording, and `null` for a missing value unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned forecast-within-hour check and the existing test suite offline.
- Add regression coverage in test/forecast-within-hour.test.mjs without changing verification rules.
