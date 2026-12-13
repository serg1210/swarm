---
title: Refuse a donation timer window longer than a week
outcome: A timer meant for expiring quota cannot spend quota every hour
feature: First contribution
size: S
paths: ["src/schedule.mjs","test/schedule-hours-cap.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/schedule-hours-cap.test.mjs"]
---
## Goal

The timer runs `swarm run --only-if-expiring <hours>` every hour. The weekly window is 168 hours, so any value above 168 is always satisfied and the timer donates every hour instead of only before the reset. scheduleSnippet accepts `--hours 500` today. Reject hours above 168 with an error that names --hours and 168. Keep 168 itself, fractional hours, the default of 12 and the task count rules.

## Acceptance

- Pass the pinned schedule-hours-cap check and the existing test suite offline.
- Add regression coverage in test/schedule-hours-cap.test.mjs without changing verification rules.
