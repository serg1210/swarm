---
title: Skip duplicate and declined issues when proposing new work
outcome: Volunteers avoid drafting fixes that maintainers have already ruled out
feature: First contribution
size: S
paths: ["src/starter-replenish.mjs","test/starter-exclusions.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/starter-exclusions.test.mjs"]
---
## Goal

Some issues still have a help wanted label after triage. When a GitHub issue also carries duplicate, invalid or wontfix, leave it out of starterCandidates. Ignore case and surrounding whitespace in labels. Continue scanning until the requested number of eligible issues is found. Keep the current ordering and duplicate checks.

## Acceptance

- Pass the pinned starter-exclusions check and the existing test suite offline.
- Add regression coverage in test/starter-exclusions.test.mjs without changing verification rules.
