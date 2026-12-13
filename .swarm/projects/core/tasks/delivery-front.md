---
title: "Show the release outcome and one useful action on the first screen"
outcome: "I can tell what we are building, when it is due and what my agent can do next"
feature: "Verified delivery"
status: "blocked"
size: "M"
paths: ["site/index.html","site/cards.mjs","site/project-list.mjs","site/delivery.mjs","test/delivery-front.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/delivery-front.test.mjs"]
---

Blocked until `core/delivery-score` and `core/delivery-route` pass. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Make the public board explain Swarm through the result people are building together.
A first-time visitor should understand the goal before choosing an agent. Use the
real project list and Versions view, including after a live activity refresh.

## Acceptance

- Lead with plain language such as “Build software together. Pick a release and let
  your agent help finish it.” Show the actual selected project's benefit, required
  checks passed out of total, original date, current code estimate and next action.
  Keep merged task counts separate. Missing timing is unknown. Use reviewed data only.
- Render a release panel in the first screen and reuse it in Versions. Use
  `ms.delivery` from the summary. Recheck nextRef against live availability at render time. For a known open scoped task, **Help build** opens
  the current exact-repo/task preview via taskLink. Never start work on page load.
  On stale data, a claim or no suitable task, replace the CTA with a reason or status.
  Preserve a visitor's explicit project, runner and task, even after refresh.
- At 100% merged show Verifying or Publishing until availability is proved. Only then
  show **Open release** and the verified URL. Escape all dynamic text. Keep the
  result discoverable after the next version starts. Leave legacy browsing available.
- Exercise both the landing and Versions paths, 375px and desktop, including a refresh
  from verifying to available. Ask a new visitor what they get, when and how to help.
  Record their answers separately from the code tests.
- Add regression coverage in `test/delivery-front.test.mjs`. Refresh affected import-map hashes and run `node --test test/site-modules.test.mjs`.
