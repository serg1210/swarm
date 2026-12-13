---
title: "Measure actual delivery against the original commitment"
outcome: "I can compare the first estimate, current forecast and delivery time even when a target moves"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["src/delivery-score.mjs","src/cli.mjs","src/stats.mjs","docs/RELEASES.md","test/delivery-score.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-score.test.mjs"]
---

Blocked until `core/delivery-proof` passes. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Count every due commitment. Answer whether a visitor could actually use the agreed
outcome by the original deadline. A later forecast, last merge or reschedule cannot
change that answer.

## Acceptance

- Export `deliveryScore(records, now)` in `src/delivery-score.mjs`. Use one record per
  contracted project/version. Count as due at or after original dueAt. Count as kept only
  if availableAt is present by that instant and the original outcome passed. Include late,
  unfinished, moved, withdrawn and scope-reduced commitments in due. List undated and
  future separately. Use exact time, including offsets. Show no percentage when due is zero.
- Each release in `projectSummaries` carries original date, dated revisions with reasons,
  current estimate, actual verified date, signed hours early or late and the raw counts.
  Freeze the opening forecast when available. Report its absolute error only for delivered
  records with that forecast. Label a merge-based estimate as time to finish code.
  For missing data say unknown. Do not recalibrate from one pilot.
- Show counts and timing in `swarm stats`, JSON, HTML and the Pages data export. Add a
  temporary-project regression covering a delayed deployment and a project with no history.
  Keep the legacy promisesKept interface stable. Use the due denominator everywhere this
  new score appears. Coordinate with core/promise-display before that task is activated.
- Add regression coverage in `test/delivery-score.test.mjs`.
