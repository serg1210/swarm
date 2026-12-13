---
title: Count only confirmed, published starter tasks
outcome: A maintainer can trust the number of starter tasks and preview links
feature: First contribution
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/starter-count.mjs","test/starter-publication.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/starter-publication.test.mjs"]
---
## Goal

Task logs use published=false for missing issues and published=null when the board could not be read. eligible currently checks only the separate unpublished flag. Require true when published is supplied. Keep rows without this field eligible when otherwise verified. Counts and suggested previews must agree.

## Acceptance

- Pass the pinned starter-publication check and the existing test suite offline.
- Add regression coverage in test/starter-publication.test.mjs without changing verification rules.
