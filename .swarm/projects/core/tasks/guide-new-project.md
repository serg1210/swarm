---
title: Send new projects through the setup pull request first
outcome: A maintainer with a new project gets the project file and the three workflows from one command, not by hand
feature: Docs
size: S
paths: ["docs/PROJECT-GUIDE.md","test/guide-new-project.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/guide-new-project.test.mjs"]
---
## Goal

`swarm adopt owner/name --open-pr` opens a draft pull request with the project file and the three GitHub workflows, and `swarm adopt owner/name --require-checks` makes the checks required after it is merged. docs/PROJECT-GUIDE.md names neither. It tells the maintainer of a new project to write `.swarm/projects/<id>/project.json` by hand and to configure CI. Once that file is on the default branch, `swarm adopt` refuses with "This repository already provides Swarm tasks", so the maintainer can no longer get the workflows that way and has to copy them. Correct two places:

- "Choose a starting point", the **New project** entry: after building a runnable baseline with a test command and pushing it to a public GitHub repository, run `swarm adopt owner/name --open-pr` before committing any file under `.swarm/projects`, because setup refuses a repository that already has a project. The vision, the first milestone and the first task go into that pull request. Keep the link to the local example.
- "4. Publish and run the first contribution", step 2: name `swarm adopt owner/name --open-pr` as the way to add the project file and the workflows, then `swarm adopt owner/name --require-checks` once that pull request is merged. Say that a repository that already has a project adds the workflows by hand, and keep the link to ADOPTING.md#set-up-ci for that. Keep the rest of step 2, including its start-here link.

docs/ADOPTING.md, "Open a setup pull request", describes both commands: link to it from at least one of the two places. Leave the example files, the other steps and the other sections unchanged.

## Acceptance

- Pass the pinned guide-new-project check and the existing test suite offline.
- Add regression coverage in test/guide-new-project.test.mjs without changing verification rules.
