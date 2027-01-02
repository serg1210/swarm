---
title: "Show a running agent only after matching fresh progress"
outcome: "A reserved task stays reserved until the chosen agent really starts"
feature: "Live activity · Phase 1"
size: "M"
status: "ready"
paths: ["site/index.html", "site/join-confirm.mjs", "test/live-launch-proof.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/live-launch-proof.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

The confirmLaunch function currently accepts any live line with the same ref and login, including the synthetic Task claimed row. Export hasRunProgress(pending, rows, now) from site/join-confirm.mjs and use it to compute active inside confirmLaunch. The rows come from the pending repository group. Keep the existing joinState compatibility and joinResult messages. The claim reserves work and disables duplicate starts. Only confirmed progress earns the Running message.

Match repo and login case-insensitively and task ref exactly. Require a non-direct writing, checking or reviewing signal with a valid ISO at, no older than sentAt, less than 15 minutes old, and no later than now. If the pending object provides a claimId, require equality. No other activity can establish progress.

## Acceptance

- Reject a same-login direct session, claimed placeholder, stale or future row, another repository or task, and end states. Keep release, review and merge precedence in joinResult.
- Use the helper at the live call site. Preserve stale availability checks, selected task, delivery confirmation and consent. Do not modify the launch payload.
- Add offline regression coverage in `test/live-launch-proof.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
