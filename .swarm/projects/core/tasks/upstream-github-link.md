---
title: Open the same list on GitHub as the selected tab
outcome: "View on GitHub" under Closed opens GitHub's closed issues, not the open ones
feature: First contribution
size: S
paths: ["site/upstream.mjs","site/index.html","test/upstream-github-link.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/upstream-github-link.test.mjs"]
---
## Goal

In "Browse all work" for a community project, `browseWork` in site/upstream.mjs lists issues for the selected tab, but its "View on GitHub ↗" link always points at `/issues` or `/pulls`, which GitHub opens filtered to open items. Under Closed the page lists closed issues while the link shows open ones; All work and Pull requests list every state. Make the link match the list: `/issues?q=is%3Aissue+is%3Aclosed` for Closed, `/issues?q=is%3Aissue` for All work, `/pulls?q=is%3Apr` for Pull requests. Keep the Open, Milestones, milestone and board links and the rest of the panel unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned upstream-github-link check and the existing test suite offline.
- Add regression coverage in test/upstream-github-link.test.mjs without changing verification rules.
