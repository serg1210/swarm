---
title: Say "1 of 1 receipt" under tokens donated
outcome: The token coverage note reads correctly when the ledger has a single receipt
feature: First contribution
size: S
paths: ["site/impact.mjs","site/index.html","test/impact-receipt-singular.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/impact-receipt-singular.test.mjs"]
---
## Goal

impactSummary in site/impact.mjs builds the coverage note under "Tokens donated" as "Reported by R of N receipts", so a ledger with one receipt that reported usage (`impact: { reports: 1, receipts: 1, tokens: 500 }`) shows "Reported by 1 of 1 receipts". Use "receipt" when the receipt count is exactly one. Keep "Reported by 2 of 3 receipts" for other counts, "No usage reported" when usage is not measured, and every other field of the summary unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned impact-receipt-singular check and the existing test suite offline.
- Add regression coverage in test/impact-receipt-singular.test.mjs without changing verification rules.
