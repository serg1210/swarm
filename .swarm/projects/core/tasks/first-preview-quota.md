---
title: Stop the preview from promising no quota was used
outcome: The swarm first preview says no Swarm task agent started and nothing was claimed, without claiming zero quota use
feature: First contribution
size: S
paths: ["src/first.mjs","test/first-preview-quota.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-preview-quota.test.mjs"]
---
## Goal

`renderFirst` in `src/first.mjs` starts every preview, with or without a task, with "Preview only. No agent started, quota spent or task claimed." The AI session that asks for the preview already uses some of the volunteer's own quota, so "no quota spent" is not true (#228). Change the header to say that no Swarm task agent was started and nothing was claimed, and drop the claim that no quota was used. Keep the rest of the preview the same: the reason line when there is no task, the task details, the "Starting uses your plan for one attempt" line and the exact start command.

## Acceptance

- Pass the pinned first-preview-quota check and the existing test suite offline.
- Add regression coverage in test/first-preview-quota.test.mjs without changing verification rules.
