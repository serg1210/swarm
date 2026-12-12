---
title: Tell volunteers when it is worth checking again
outcome: People who find a busy task get a realistic time to check back
feature: First contribution
size: S
starterHours: 24
paths: ["src/first.mjs", "test/first-retry.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-retry.test.mjs"]
---
## Goal

When a volunteer encounters a full queue, distinguish work in progress from changes waiting for review.

## Acceptance

- If firstPreview finds no option and claimed rows have unsubmitted claims with a valid future exp, include the earliest such expiry as a UTC ISO timestamp in the reason.
- Call it an estimate or a time to check again. A claim may be submitted or renewed. Never promise availability or show a start command.
- Ignore invalid, missing, expired and submitted claim times. Do not change the preview when an open task exists.
- Cover the change in `test/first-retry.test.mjs`. Keep the existing suite green.
