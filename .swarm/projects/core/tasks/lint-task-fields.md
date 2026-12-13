---
title: Catch a misspelled task size or a verify that is not a list
outcome: swarm lint fails on task files the loader cannot use as written
feature: First contribution
size: S
paths: ["src/lint.mjs","test/lint-task-fields.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/lint-task-fields.test.mjs"]
---
## Goal

swarm lint accepts `size: s` or `size: XL`, so the task silently stops counting as a starter, and accepts `verify: "node --test x"`, which then makes loading the project throw `(meta.verify || []).map is not a function`. Report a size other than S, M or L, and a verify that is not a list of commands or `{ name, run }` steps. A missing size or verify stays valid.

## Acceptance

- Pass the pinned lint-task-fields check and the existing test suite offline.
- Add regression coverage in test/lint-task-fields.test.mjs without changing verification rules.
