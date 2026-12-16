---
title: "Sign receipts without inventing missing usage measurements"
outcome: "Hosts without metering produce a verifiable receipt with an empty usage object."
status: "ready"
size: "S"
sourceIssue: "https://github.com/serg1210/swarm/issues/359"
paths: ["src/receipt.mjs"]
verify: ["node --test .swarm/projects/core/tasks/issue-359.test.mjs"]
---

Source issue https://github.com/serg1210/swarm/issues/359

## Goal
Handle unavailable measurements in buildReceipt before signing, while keeping actual measurements unchanged and covered by the receipt signature.

## Acceptance
- Normalize null or omitted usage to an empty object without adding token or cost fields.
- Reject arrays and primitive usage values before returning a signed receipt.
- Preserve measured values, including explicit zeroes, and verify the signature after a JSON round trip.
- Changing signed usage must invalidate the signature. Keep the schema and CI checks intact.
