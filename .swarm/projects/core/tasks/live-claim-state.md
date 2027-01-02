---
title: "Separate reservations from fresh worker signals on the detailed board"
outcome: "A task stays unavailable while reserved without inflating the working count"
feature: "Live activity · Phase 1"
size: "M"
status: "ready"
paths: ["site/live.mjs", "site/cards.mjs", "site/index.html", "test/live-claim-state.test.mjs"]
after: ["live-checkin-footer", "live-launch-proof"]
verify: ["node --test .swarm/projects/core/tasks/live-claim-state.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

In workingNow keep the winning reservation until its real release, submission or expiry. Mark a claim with no matching progress quiet immediately, including a brand-new claim. Carry a reserved flag for a task without a matching progress record and give the board a plain Reserved label for that state. Preserve the existing q state and avoid counting it as open or working. A real signed starting update can be displayed as starting. It must not be confused with the synthetic claim fallback.

Expose agent on liveFeed and checkIns from the existing fixed provider labels (Codex, Claude, Claude Code, Claude Cowork, Hermes, OpenCode or Agent). Map unknowns to Agent. For task progress with both a claimId and known claim ID, reject mismatches before selecting the latest update. Keep earlier signed formats readable.

## Acceptance

- A bare claim remains in the map but contributes no spinner, active count or launch action. A fresh matching writing/checking record restores activity. Respect claim TTL, expiry, terminal phases and stale feeds.
- Keep the existing progress-board, task-activity, presence and project-list checks passing. Do not modify the claim resolver or signed documents.
- Keep provider, step, status, observation time and link on the path to the default and detailed boards. Do not infer a role.
- Add offline regression coverage in `test/live-claim-state.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
