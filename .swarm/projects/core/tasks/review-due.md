---
title: Show the response target and flag long-open PRs on the project page
outcome: Volunteers see who plans to respond and maintainers can spot PRs worth checking
feature: Review and return
status: blocked
size: M
paths: ["site/cards.mjs", "site/first.mjs", "site/index.html", "test/review-due.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/review-due.test.mjs"]
---
## Goal

Promote after `core/review-target` and `core/first-on-page` merge. Give people a
reason to check an aging PR on the board. An open PR may already have a response,
so the age of the PR alone cannot establish a missed review.

## Acceptance

- In `firstCard` and the open task's `pieceTip`, show the @login and the response
  target in hours from PR creation. Use task metadata only. A valid pair is a
  `reviewer` login of 1–39 ASCII letters, digits and single interior hyphens,
  and numeric `reviewHours` of 24 or 48. Omit the hint for missing, malformed or
  incomplete values, including older site snapshots. Treat all fields as text.
- Use `liveProject`'s existing `now` and the matching open PR's `created` timestamp
  to check elapsed time on each refresh. At or beyond the response window, add
  a visible “Check PR” hint with @login and target hours in both the map tip and
  the Tasks list beside the existing PR link. Keep the action keyboard accessible.
- Do not flag a claim, closed or merged PR, or a missing, invalid or future opening
  time. Consider only the current PR on a resubmission. Never infer reviewer
  inactivity, a missed deadline or an approval. Leave task states, selection,
  forecast and claim logic alone. No new requests, notifications or timers.
- Refresh the import map hashes in `site/index.html`. Add offline regression tests
  in `test/review-due.test.mjs` with a fixed clock and old snapshots.
