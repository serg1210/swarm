---
title: Show maintainers how to submit and reopen a project from the browser
outcome: A maintainer can find their saved issue and understand what approval means
feature: First contribution
size: S
paths: ["docs/ADOPTING.md"]
verify: ["node --test .swarm/projects/core/tasks/proposal-walkthrough.test.mjs"]
---
## Goal

Add a short section headed Submit a project from the browser in the adoption guide. Link to the official site. Use the visible button labels and describe a public GitHub issue, the draft, Create, cancellation, the share link and what to do during a rate limit. Explain that publishing a proposal still requires maintainer review and a registry change to be listed. Keep the existing CLI instructions intact.

## Acceptance

- Pass the pinned proposal-walkthrough check and the existing test suite offline.
- Keep the new section under 225 words. Use a public example and omit credentials.
