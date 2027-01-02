---
title: "Measure runner-to-browser delivery and newcomer participation"
outcome: "Maintainers can decide whether to expand the pilot using observed delivery and contribution data"
feature: "Live activity · Phase 3"
size: "M"
status: "draft"
verify: ["node --test .swarm/projects/core/tasks/live-pilot-evidence.test.mjs"]
paths: ["src/activity-audit.mjs", "docs/ACTIVITY.md", "docs/LIVE-ACTIVITY-PRD.md", "test/live-pilot-evidence.test.mjs"]
after: ["live-stream-recovery"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 3

Extend the observability-audit design with event-level checks. Match emission, accepted event and actual browser render on synchronized test clocks. Separate synthetic tests from consented visitor metrics. Include the existing release table and a rollback rehearsal.

## Acceptance

- Report counts by host and provider. At least 95% of start, phase and terminal events must render within five seconds in a visible connected browser. Include missing events in the denominator.
- Report five-second comprehension, first confirmed task, first PR in seven days, day-seven return, uncertainty, false activity and unintended starts against the GitHub-only baseline. No expansion without a documented decision.

## Before publication

Keep in draft. The pinned check exercises the local rehearsal only. A maintainer must approve the service location, consent and retention policy, grant verifier, operational limits and public disclosures before enabling any external traffic or publishing this task.
