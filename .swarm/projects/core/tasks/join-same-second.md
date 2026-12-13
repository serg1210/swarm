---
title: Show a submitted PR even when a release arrives in the same second
outcome: A contributor sees the same result after a refresh
feature: First contribution
size: S
paths: ["site/join-confirm.mjs","site/index.html","test/join-same-second.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/join-same-second.test.mjs"]
---
## Goal

GitHub rounds timestamps to seconds. joinState currently chooses whichever terminal event comes last in the response when times tie. Use the newest matching timestamp first. Within that timestamp a submission outranks a release, which outranks work in progress. Preserve the login, task and repository checks.

## Acceptance

- Pass the pinned join-same-second check and the existing test suite offline.
- Update only the matching module hash in the import map of site/index.html and run node --test test/site-modules.test.mjs.
- Add regression coverage in test/join-same-second.test.mjs without changing verification rules.
