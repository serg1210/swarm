---
title: "Keep direct check-in parsing consistent across the board and CLI"
outcome: "Valid sessions stay visible, renewable and stoppable without accepting arbitrary notes"
feature: "Live activity · Phase 1"
size: "M"
status: "ready"
paths: ["site/activity.mjs", "site/live.mjs", "site/check-in.mjs", "src/presence.mjs", "test/live-checkin-footer.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/live-checkin-footer.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

PR #562 already normalizes the Claude footer during Pages projection and CLI renewal. Direct checkIns still drops the same raw signal. Close that gap and pin the existing behavior across all paths. Handle the standard footer in the pinned fixture after a valid one-line signal. Preserve the cloud URL variants supported by #562. Keep the original strict grammar and plain signals for all supported agents. Apply the same rule to direct reads, Pages projection, browser cache reuse, CLI pulse and stop. Only the fixed signal may survive projection.

Share one browser parser between ingestion and display. Keep the CLI compatible with the existing package contents. Test parity between the two entry points instead of importing an unpackaged site file into the CLI. No changes to the outbound format or access checks.

## Acceptance

- Accept the same 273 sanitized samples in direct reads and projection, including 92 with a footer. Preserve existing Codex and plain Claude signals. Retain one session per comment ID.
- Reject extra text, lookalike links, repeated footers, other threads and malformed signals. Reject wrong authors on writes. Keep the GitHub timestamp, 15-minute expiry and stop semantics.
- Pulse and stop edit the original owned comment. Test with a fake API and include the existing presence and package-site-modules suites.
- Add offline regression coverage in `test/live-checkin-footer.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
