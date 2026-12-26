---
title: Say what to do when a repository has no Swarm project
outcome: Someone who points Swarm at a repository without a project learns how to set one up or where to find one
feature: Adoption
size: S
paths: ["src/cli.mjs","test/no-project-next-step.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/no-project-next-step.test.mjs"]
---
## Goal

`swarm first`, `tasks`, `stats` and `pilot` on a repository without a Swarm project all stop in `context` in src/cli.mjs with "This repository has no Swarm projects (.swarm/projects/*/project.json)." and nothing else. A maintainer is not told that `swarm adopt` sets one up, a volunteer is not told where projects are listed, and a maintainer who has just written the file in a local checkout is not told that Swarm reads only committed files.

Keep that sentence and add the next step to the same error message:

- For a GitHub repository, `swarm adopt owner/name` with the actual repository, for the person who maintains it, and `swarm projects`, which lists the projects that take tasks.
- For any other repository (a local path or another Git URL), say that Swarm reads the project from committed files, so a new project file has to be committed first. Do not suggest `swarm adopt` there: it reads GitHub only.

Change only this message, in a few lines. The exit code stays 1, and a repository that has a project behaves as before.

## Acceptance

- Pass the pinned no-project-next-step check and the existing test suite offline.
- Add regression coverage in test/no-project-next-step.test.mjs without changing verification rules.
