---
title: "Route an opted-in run to the next useful step of one release"
outcome: "My agent works on a required task or tells me exactly why the release is waiting"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["src/delivery-route.mjs","src/cli.mjs","docs/RELEASES.md","test/delivery-route.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-route.test.mjs"]
---

Blocked until `core/delivery-proof` passes. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Test one bounded autonomous loop. A volunteer selects a release once. Each run uses
current claims, reviews and receipts to select its next useful action. Keep general task
weighting in core/focus-current-version separate from explicit release selection.

## Acceptance

- Add `swarm run --repo owner/repo --project ID --delivery VERSION`. Require exactly
  one existing contracted release. Scope review and work selection before the normal
  maintain or review pass. No unrelated work, implicit paid retry or automatic publication.
- In `src/delivery-route.mjs` export `nextDelivery(input)` as exercised below. Normalize
  current board rows into scoped task IDs with state and optional review eligibility.
  Prefer an eligible independent review. Otherwise choose the first open S/M task with
  all prerequisites done, in contract order. Respect an explicit task or explain why
  it must wait. Claims, unpublished work, stale board reads and missing rows never qualify.
- Dispatch one eligible review or build through the existing path and exit. Refresh before
  claiming. A race produces wait, never an unrelated fallback. Emit verify, publish or
  done when responsibility passes to a reviewer, owner or user. Include a reason and
  next responsible role for waits and stops. Use the same selector for the board’s
  `ms.delivery.nextRef` when fresh claim data is available. Omit it when uncertain.
  These signals spend no agent quota.
- A failed required check routes to the owner to authorize one scoped repair. Use the
  reviewed milestone repair history to count attempts per original check across runs.
  At two attempts, withdrawn scope or depleted budget, stop. A cosmetic issue goes to
  the next version. A new candidate invalidates earlier checks. Keep default runs intact.
- Test the real command with a fake board and runner. Record the ordered calls and prove
  zero dispatches for stale data, self-review, a race and exhausted attempts.
- Add regression coverage in `test/delivery-route.test.mjs`.
