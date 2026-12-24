---
title: Show nearly a million tokens as 1.0M in release notes
outcome: Release notes never show a token total such as "1000k tokens"
feature: First contribution
size: S
paths: ["src/release.mjs","test/release-token-round.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/release-token-round.test.mjs"]
---
## Goal

The last line of `releaseNotes` in src/release.mjs abbreviates the token total. A total from 999,500 to 999,999 is rounded to thousands after the million check, so `swarm release-notes` prints "1 task · 1000k tokens · …". Show such totals as "1.0M". Keep every other total as it is now: "999k" for 999,400, "113k" for 113,000, "1.5M" for 1,500,000 and the plain number below 1,000.

## Acceptance

- Pass the pinned release-token-round check and the existing test suite offline.
- Add regression coverage in test/release-token-round.test.mjs without changing verification rules.
