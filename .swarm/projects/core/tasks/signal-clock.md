---
title: Show when someone is already working on a task
outcome: A future release or submission cannot make a busy task look free
feature: First contribution
status: blocked
deliveredBy: maintainer
size: S
paths: ["site/live.mjs","site/index.html","test/signal-clock.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/signal-clock.test.mjs"]
---
## Goal

An update may be a few seconds ahead of a visitor’s clock. activeClaims ignores future claims but applies future releases and submissions immediately. Use the same time boundary for every event. Honor an event at the current instant, and preserve same-second ordering, worker matching and expiry.

## Acceptance

- Pass the pinned signal-clock check and the existing test suite offline.
- Update only the matching module hash in the import map of site/index.html and run node --test test/site-modules.test.mjs.
- Add regression coverage in test/signal-clock.test.mjs without changing verification rules.
