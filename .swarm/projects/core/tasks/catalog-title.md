---
title: Keep long external task titles readable in the project list
outcome: One external title cannot fill the entire board
feature: First contribution
size: S
paths: ["src/catalog-tasks.mjs","test/catalog-title.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/catalog-title.test.mjs"]
---
## Goal

The public catalog currently copies every character of an external task title. Fold whitespace to single spaces and trim. Ignore blank titles. Keep at most 160 Unicode code points, including a final ellipsis when shortened. Do not split emoji surrogate pairs or mutate the source. Preserve existing task filters, ordering and the done state.

## Acceptance

- Pass the pinned catalog-title check and the existing test suite offline.
- Add regression coverage in test/catalog-title.test.mjs without changing verification rules.
