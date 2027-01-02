---
title: "Keep each working session and its current step in the project view"
outcome: "Five agents sharing one account appear as five sessions and one contributor"
feature: "Live activity · Phase 1"
size: "M"
status: "ready"
paths: ["site/swarm-bridge.mjs", "test/live-session-rows.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/live-session-rows.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

Update projectList in site/swarm-bridge.mjs. Keep count as distinct case-insensitive logins for compatibility. Expose sessionCount separately. Derive both from the same scoped live rows. Key direct sessions by comment key or session ref and tasks by ref and claimId, falling back to the worker key for older rows. Keep the latest observation for each session. Preserve existing history, contribution, preview and availability behavior.

For each active row keep who, ref, at, phase, step, total, agent, status and safe GitHub evidence URL when available. Use the task title as context. Include the status in text so a move from writing to testing is visible. A direct session can retain its phase description. Role entry belongs to Phase 2.

## Acceptance

- Deduplicate repeated samples, keep different sessions from the same login and isolate repositories and projects. Never infer a working row from a bare task claim, a claim-only placeholder, a PR or a terminal report.
- Return null for both counts and no active rows offline. A fresh empty feed has two zeros. Keep inactive history visible.
- Retain a valid matching issue comment URL only. Do not turn arbitrary URLs or unknown provider values into active links or agent names.
- Add offline regression coverage in `test/live-session-rows.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
