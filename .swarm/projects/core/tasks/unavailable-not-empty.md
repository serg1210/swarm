---
title: Do not say a project has no tasks when its data did not load
outcome: Unread projects say "Project data unavailable", and new ones "No tasks yet" instead of "0 of 0 tasks done"
feature: Project page
size: S
paths: ["site/project-list.mjs","site/index.html","test/unavailable-not-empty.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/unavailable-not-empty.test.mjs"]
---
## Goal

When Swarm cannot read a project, the page gets it with `available: false` and an empty task list. Next to the "Data unavailable" label, site/project-list.mjs then still presents the empty list as a fact: the progress column and the Overview tab say "No tasks yet", the Tasks tab "No tasks published yet.", the Versions tab "No versions planned.", the "Read vision" dialog "0 of 0 tasks done. Waiting for current activity." and "No versions planned yet.", and the Progress slide of the trailer "0 of 0 tasks done". The project may have many tasks and versions, so all of these are guesses.

For a project with `available === false` and no tasks, show "Project data unavailable" in each of those places (`projectCard`, the Overview, Tasks and Versions tabs of `projectLayers`, both sections of `visionView`, and the Progress frame of `trailerFrames`) and none of the sentences above. The Contribute tab already says "Project data unavailable. Check again later."

For a project that was read and really has no tasks, `visionView` and the Progress frame of `trailerFrames` also say "0 of 0 tasks done"; say "No tasks yet" there instead, without the row of zero counts. Its progress column, Tasks tab and Versions tab keep their wording. Projects with tasks, the buttons, the labels and the table's "—" cells stay unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned unavailable-not-empty check and the existing test suite offline.
- Add regression coverage in test/unavailable-not-empty.test.mjs without changing verification rules.
