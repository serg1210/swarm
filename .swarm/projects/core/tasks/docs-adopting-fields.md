---
title: Make the adoption guide match what swarm lint accepts
outcome: A maintainer who follows docs/ADOPTING.md writes files that pass swarm lint first time
feature: Docs
size: S
paths: ["docs/ADOPTING.md","test/docs-adopting-fields.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/docs-adopting-fields.test.mjs"]
---
## Goal

docs/ADOPTING.md is the reference for `project.json` and task files. A maintainer who follows it can write files that `swarm lint` (src/lint.mjs) rejects, and some fields this repository uses are not described. Correct these places.

In "Add a project":

- The introduction says "Every key is optional" and `verify` shows the default `[]`. Lint reports "no verify steps" without at least one. Say that `verify` is required and needs at least one step.
- `name` and `description` appear only in the JSON example. Give each a list entry.
- `rules`: each rule's text is at most 200 characters.
- `milestones`: `benefit` is required and at most 120 characters. The entry leaves out three optional keys: `opened` (the ISO date from which the version can open and get its promise date), `promise` (how a maintainer moves that date: an object with `promiseAt`, the new date, `at`, the day it was moved, and a `reason`) and `delivery` (the release evidence; link to RELEASES.md#verify-a-delivery).

In "Write tasks", under "Frontmatter keys":

- `size` is called "a hint such as `S`, `M` or `L`". Those are the only values lint accepts.
- `status` says "Use any other value, such as `draft`". Lint accepts only `ready`, `draft` and `blocked`.
- `deliveredBy`, `sourceIssue` and `dependencies` have no entry in this list. `deliveredBy: maintainer` marks a task a maintainer finished outside Swarm and needs `status: blocked` and a pinned `<task-id>.test.mjs` beside the task file. `sourceIssue` is the link `swarm import-issue` writes. `dependencies` is explained under "Practice checks": point there.

Do not write "Every key is optional", even with an exception after it; say that only `verify` is required. In the `size` and `status` entries list the accepted values, and do not use the words "such as" or "any other value", not even to say that lint rejects them. Keep one list entry per key, starting with the key in backticks. Leave the other sections, their order and the code unchanged.

## Acceptance

- Pass the pinned docs-adopting-fields check and the existing test suite offline.
- Add regression coverage in test/docs-adopting-fields.test.mjs without changing verification rules.
