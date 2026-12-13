---
title: Count only valid pull request links in pilot results
outcome: Malformed links do not inflate the count of verified pilot PRs
feature: First contribution
size: S
paths: ["src/pilot.mjs","test/pilot-pr-address.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pilot-pr-address.test.mjs"]
---
## Goal

pilotScore accepts dot segments and impossible GitHub owner names. Validate the repository portion with the existing slug helper in src/catalog-entries.mjs. Reject pull numbers outside the positive safe integer range. Preserve the exact HTTPS link format, case-insensitive duplicate detection and offline scoring. A well-formed link still requires the organizer to verify the PR.

## Acceptance

- Pass the pinned pilot-pr-address check and the existing test suite offline.
- Add regression coverage in test/pilot-pr-address.test.mjs without changing verification rules.
