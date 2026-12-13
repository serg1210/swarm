---
title: "Freeze one user outcome and its acceptance checks before work starts"
outcome: "Before I contribute I can see what I will get, what is excluded and when it is due"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["src/delivery-contract.mjs","src/lint.mjs","docs/RELEASES.md","test/delivery-contract.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-contract.test.mjs"]
---

Blocked until the owner records a pilot verdict, including an inconclusive or failed run. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Turn the pilot agreement into a small, reviewable addition to a milestone in the owning
repository. Reuse the milestone benefit for one user outcome and its task list for scope.
Keep legacy milestones valid. This complements the size and cut rules in core/version-lint.

## Acceptance

- For opted-in milestones validate the shape in the pinned test with
  `contractErrors(milestone, tasks, original?)` in `src/delivery-contract.mjs`. Return
  an array of actionable strings. Use the real task catalog (id and size) in `lintRepo`.
- Require a nonblank benefit, 1–3 distinct feature names, 3–5 distinct checks with IDs and
  observable expected results, at least one exclusion, 1–10 unique existing S/M task IDs,
  explicit UTC opening and original due instants in order, and an HTTPS destination.
  Validate optional `after` edges between scoped task IDs. Reject cycles and unknown IDs.
- When original is supplied, flag changes to the benefit, task set, or contract. Add a
  base/current comparison example to the owner review guide. Keep forecast updates, dated
  moves and evidence outside this contract. A different outcome gets a new version ID.
- Add a temporary project fixture showing `swarm lint` reports an impossible date, an L task
  and an untestable check. Document selecting the smallest set needed for the outcome.
  Leave the real manifest and existing promises untouched.
- Add regression coverage in `test/delivery-contract.test.mjs`.
