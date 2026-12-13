---
title: "Show contributors what shipped without asking them to run another task"
outcome: "When I return I see my exact contribution, the working release and the next way to help"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["src/delivery-credit.mjs","src/cli.mjs","src/briefing.mjs","src/history.mjs","docs/RELEASES.md","test/delivery-credit.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-credit.test.mjs"]
---

Blocked until `core/delivery-proof` passes. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

A volunteer who gave one task can return after launch and open the working result
without spending quota. Make a durable entry in history. Let the existing ship-notice
task reuse this data for its separate next-run offer.

## Acceptance

- Export `deliveryCredits({repo, project, me, releases, receipts, seen})` from
  `src/delivery-credit.mjs`. Return one record per available release I helped deliver,
  newest first. Use valid merged receipts, exact project/task refs and signer IDs.
  Match within one repository, deduplicate repeated receipts and ignore display-name matches.
- Include `key` stable per repo/project/version/signer, `refs` in scope order, outcome,
  URL, delivery time and `unread` from seen keys. A rescheduled or refreshed release keeps
  its key. No credit for work merely submitted, failed, or still verifying.
- Add a read-only `swarm history --deliveries` view including JSON. Use the chosen
  repository's ledger and verified summaries. Show “You helped ship …”, my specific work,
  **Open release**, and an optional scoped next-task preview. With no identity, missing
  data or no match say so. Existing history and totals stay intact.
- Surface unread results in the normal text briefing even with no quota. Save seen keys
  locally only after displaying them, scoped to the signer. History remains accessible.
  Test two app invocations, offline handling and JSON reads. No outbound messages,
  automatic shares or donation. Keep the existing offers work in core/ship-notice.
- Add regression coverage in `test/delivery-credit.test.mjs`.
