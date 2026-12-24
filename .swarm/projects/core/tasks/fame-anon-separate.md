---
title: Keep anonymous volunteers apart in the hall of fame
outcome: Volunteers without a GitHub handle are listed separately and are not linked to github.com/anon
feature: First contribution
size: S
paths: ["src/fame.mjs","test/fame-anon-separate.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/fame-anon-separate.test.mjs"]
---
## Goal

A worker without a GitHub handle signs as `anon` (src/identity.mjs). `hallOfFame` in src/fame.mjs groups workers by handle, so every anonymous volunteer merges into one person, and `swarm stats` can tell an anonymous user "You: #1 of 1, 5 tasks" for other people's work. That person also gets the profile and avatar of the real GitHub account `anon`. Keep each `anon` worker as its own entry, and give `anon` entries no profile or avatar link. Keep grouping by handle (case-insensitive) for everyone else, and keep ranking, badges and the limit unchanged.

## Acceptance

- Pass the pinned fame-anon-separate check and the existing test suite offline.
- Add regression coverage in test/fame-anon-separate.test.mjs without changing verification rules.
