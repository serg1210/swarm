---
title: Refuse a blank verify command in swarm new-task
outcome: swarm new-task --verify " " explains the problem instead of writing a task that swarm lint rejects
feature: First contribution
size: S
paths: ["src/task-template.mjs","test/new-task-blank-verify.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/new-task-blank-verify.test.mjs"]
---
## Goal

`taskTemplate` in src/task-template.mjs refuses a blank title, outcome or feature, but writes a blank verify command as `verify: ["  "]`. `swarm lint` then reports "verify[0] must be a command or a { name, run } step" for the file `swarm new-task` just printed. Throw a TypeError naming `verify` when a verify entry is empty or only whitespace. Keep valid commands exactly as given (including commas and inner spaces), an omitted verify, and the handling of paths unchanged.

## Acceptance

- Pass the pinned new-task-blank-verify check and the existing test suite offline.
- Add regression coverage in test/new-task-blank-verify.test.mjs without changing verification rules.
