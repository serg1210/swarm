---
title: Ask for the project's vision when a repository joins Swarm
outcome: A maintainer adding a repository is asked for its vision and first milestone before its tasks
feature: Vision to work
size: S
paths: ["src/adopt-kit.mjs","test/setup-asks-vision.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/setup-asks-vision.test.mjs"]
---
## Goal

`swarm adopt <owner/name> --open-pr` opens a setup pull request with a project.json and a checklist, both built by `setupPull` in src/adopt-kit.mjs. The project.json has no `vision` and no `milestones`, and the checklist never mentions either. Without them, the agent that does a task, the agent that reviews it and the project page cannot say what the work is for, and the maintainer is never told that anything is missing.

Add one unchecked item to the checklist, after the item about `project.json` and its test command and before the item about tasks. It asks the maintainer to add to that file a `vision`, one line on where the project is going in its users' terms, and a first entry in `milestones` with a `benefit`, what reaching it gives users. It must appear both in `body` and in `bodyCommitted`, with and without draft tasks. Do not write a vision or milestone into project.json: only the maintainer knows it. Keep the files, workflows and every other checklist item unchanged.

## Acceptance

- Pass the pinned setup-asks-vision check and the existing test suite offline.
- Add regression coverage in test/setup-asks-vision.test.mjs without changing verification rules.
