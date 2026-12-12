---
title: Count volunteers brought in by other volunteers
outcome: Organizers can see how many invited friends reached a verified change
feature: First contribution
size: S
starterHours: 24
paths: ["src/pilot-outcomes.mjs", "test/pilot-referrals.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pilot-referrals.test.mjs"]
---
## Goal

Measure person-to-person growth from optional, manually confirmed pilot slots. A copied invite alone tells us nothing about who actually joined.

## Acceptance

- In pilotOutcomes, when any attempt has invitedBySlot, require every attempt to have a valid pilot slot. Use the existing pilotScore validation. Each referring slot must be another participant in the same log. Reject self-referrals, unknown slots and cycles, regardless of row order.
- Include referrals with numeric joined and verifiedPrs counts. Count one join per referred slot and a verified result only for a referred slot with a verified PR. Leave output unchanged if no referrals are recorded.
- Do not collect names, addresses, account IDs, browser events or contact lists. Keep the existing output anonymous and errors generic.
- Cover the change in `test/pilot-referrals.test.mjs`. Keep the existing suite green.
