---
title: Show what the project is for in the first-task preview
outcome: A newcomer sees the project's vision next to the task before deciding to start
feature: One-click start
size: S
after: ["first-network-label"]
paths: ["src/first.mjs","test/first-preview-vision.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-preview-vision.test.mjs"]
---
## Goal

`swarm first` is the first thing a newcomer runs, and it never says what the project is trying to build. `firstPreview` in src/first.mjs receives each row's project, including the `vision` from its project.json, but the preview and its text show only the repository, task, title, outcome, paths and checks. Add a `vision` field to the preview when a task is offered: the project's `vision`, or its `description` when it has no vision. In `renderFirst`, print it on one line of its own that starts with "Project vision", before the editable paths. When the project states neither, leave out both the field and the line. An empty or blank value counts as not stated. Hidden and control characters must be replaced as in the other lines. Keep the choice of task, the start command as the last line, the empty-queue message and every other field and line unchanged.

## Acceptance

- Pass the pinned first-preview-vision check and the existing test suite offline.
- Add regression coverage in test/first-preview-vision.test.mjs without changing verification rules.
