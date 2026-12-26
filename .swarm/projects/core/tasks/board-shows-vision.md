---
title: Show the project's vision on the chat board
outcome: Anyone opening the project board in chat reads what the project is for under its name
feature: Vision to work
size: S
after: ["board-refresh-retry"]
paths: ["src/project-app.mjs","test/board-shows-vision.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/board-shows-vision.test.mjs"]
---
## Goal

`projectSnapshot` in src/project-view.mjs puts a `vision` in every snapshot (the project's vision, or its description), and the board that `projectHtml` in src/project-app.mjs shows in the chat ignores it: the header has only the repository and the project's name. Show `data.vision` in the header, below the name, in an element with the id `vision`. Write it as text, never as HTML, like the other fields. Hide the element when the vision is missing or blank, also when a later update no longer has one, and update it when it changes. Keep the text clear of the drawing in the corner, as the name is, on narrow screens too. A snapshot saved to a file shows it as well. Keep everything else on the board unchanged.

## Acceptance

- Pass the pinned board-shows-vision check and the existing test suite offline.
- Add regression coverage in test/board-shows-vision.test.mjs without changing verification rules.
