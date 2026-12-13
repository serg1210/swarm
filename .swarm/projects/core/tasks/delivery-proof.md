---
title: "Require a working build before a version counts as delivered"
outcome: "I can open the exact build that passed the promised checks and see when it became available"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["src/delivery-proof.mjs","src/milestones.mjs","src/cli.mjs","docs/RELEASES.md","test/delivery-proof.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-proof.test.mjs"]
---

Blocked until `core/delivery-contract` passes. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Separate the last merge from the first verified delivery. A reviewer other than the builders
tries the candidate and records each check. Start with a reviewed record in the owning
repository. No publishing service or automatic deployment is required.

## Acceptance

- Implement `deliveryState({contract, complete, builders, candidate, evidence})` in
  `src/delivery-proof.mjs`. The pinned test defines the inputs. The owner records the candidate
  commit and evidence alongside the milestone in the protected manifest. The builder IDs come
  from the scoped merged receipts. Require coverage for every original task before setting
  complete. Missing identities or checks keep the version unverified.
- Return `{phase, availableAt, url}`. Use building until all tasks merge, verifying for
  absent, stale, duplicate, failed or self-reviewed checks, publishing after all checks pass
  on this candidate, and available only with a successful live check of the promised HTTPS
  destination on that same commit. Each check ID must appear exactly once.
- The availability instant is the later of independent acceptance and successful live use,
  both valid UTC timestamps after opening. Before that, return null for both public fields.
  Document recording a browser action and deployment permalink for each release. Expose only
  the public projection, expected checks and outcome. Keep private notes out of Pages.
- Wire this through `roadmap`, `milestoneLine` and `projectSummaries` into CLI and site data.
  Set `ms.delivery` to the result plus `passed` (independently passed checks for this
  candidate), `total` (all required checks) and `dueAt` (original UTC deadline).
  Preserve a completed but unverified contract until publication. For contracted releases only,
  set `promise.shippedAt` from availableAt. Preserve original dueAt without receipt history.
  Exercise the real summary path with a temporary checkout, then a candidate change.
- Add regression coverage in `test/delivery-proof.test.mjs`.
