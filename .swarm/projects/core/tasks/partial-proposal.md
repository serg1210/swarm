---
title: Check for newer proposals before marking one closed
outcome: An interrupted lookup cannot hide a newer open proposal behind an old closed issue
feature: First contribution
status: blocked
deliveredBy: maintainer
size: S
paths: ["site/proposal-history.mjs","site/index.html","test/partial-proposal.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/partial-proposal.test.mjs"]
---
## Goal

A GitHub request can fail between an old closed proposal and a later open one. Return unknown with no record if the partial history has only closed matches. Keep confirmed open matches visible. On a complete read preserve the earliest open or newest closed match. Never offer a duplicate on an incomplete lookup.

## Acceptance

- Pass the pinned partial-proposal check and the existing test suite offline.
- Update only the matching module hash in the import map of site/index.html and run node --test test/site-modules.test.mjs.
- Add regression coverage in test/partial-proposal.test.mjs without changing verification rules.
