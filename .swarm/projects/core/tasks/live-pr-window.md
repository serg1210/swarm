---
title: "Summarize recent project pull requests without double counting"
outcome: "Visitors can see recent contributions even while nobody is working"
feature: "Live activity · Phase 1"
size: "S"
status: "ready"
paths: ["site/target-activity.mjs", "test/live-pr-window.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/live-pr-window.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

Add a pure named export recentActivity(project, events, now) next to activityFor. Input is a scoped project with repo and project fields, the existing event records and an explicit millisecond clock. Return {opened, merged, latestMerge} for the trailing 24 hours. latestMerge is null or {pr, t} using the latest matching merge timestamp. This helper describes observed activity. The later UI task will label partial feeds and stale data.

Reuse activityFor and accept only valid project task refs, positive safe integer PR numbers and valid timestamps in the interval (now minus 24 hours, now]. Handle missing or malformed input without making requests.

## Acceptance

- Count submitted and opened as one opening per repository and number. Count merged independently. A PR opened and merged in the window contributes once to each.
- Exclude reports, receipts without PR numbers, claims, direct sessions, future rows, unrelated projects and repositories. Do not rely on sort order or mutate inputs.
- Return zero counts and null latestMerge when no valid records match.
- Add offline regression coverage in `test/live-pr-window.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
