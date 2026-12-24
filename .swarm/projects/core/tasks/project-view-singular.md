---
title: Say "1 of 1 task merged" in swarm project
outcome: The project summary reads "1 of 1 task merged" for a project with one task
feature: First contribution
size: S
paths: ["src/project-view.mjs","test/project-view-singular.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/project-view-singular.test.mjs"]
---
## Goal

`projectView` in src/project-view.mjs builds the first line of `swarm project` and of the `swarm_project` connector tool. For a project with one task it reads "Swarm core · 1 of 1 tasks merged · 1 yours". Use "task" when the project has exactly one task, and keep "tasks" for 0 and for 2 or more. Leave the rest of the line, the other lines and the returned fields unchanged.

## Acceptance

- Pass the pinned project-view-singular check and the existing test suite offline.
- Add regression coverage in test/project-view-singular.test.mjs without changing verification rules.
