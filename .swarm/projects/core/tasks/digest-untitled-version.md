---
title: Name every version in the daily digest
outcome: The digest says "v1: 1 task today" instead of ": 1 task today" for a version without a title
feature: First contribution
size: S
paths: ["src/digest.mjs","test/digest-untitled-version.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/digest-untitled-version.test.mjs"]
---
## Goal

A milestone's title is optional in project.json, and milestoneProgress in src/milestones.mjs already falls back to its id. `dailyDigest` in src/digest.mjs uses the raw title, so a merge into milestone `{ "id": "v1", "tasks": ["a"] }` prints the line ": 1 task today" with no version name. Use the milestone id when it has no title. Keep the escaping of titles, the line format and every other part of the digest unchanged.

## Acceptance

- Pass the pinned digest-untitled-version check and the existing test suite offline.
- Add regression coverage in test/digest-untitled-version.test.mjs without changing verification rules.
