---
title: Keep the chat board following a run after one failed update
outcome: The project board in chat catches up by itself after a short connection problem
feature: Project board
size: S
paths: ["src/project-app.mjs","test/board-refresh-retry.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/board-refresh-retry.test.mjs"]
---
## Goal

While a run is active, the board that `projectHtml` in src/project-app.mjs puts in the chat asks for an update every 15 seconds. `refresh` clears that timer first, and only a successful update sets it again. So after one failed or unanswered request the board says "Refresh unavailable · showing last update" and never asks again: it shows the run as still working, however long ago it finished, until someone presses Refresh.

When an update fails while the last known state is a running one, schedule the next automatic update after the same 15 seconds. Keep one timer and one request at a time, and keep the "Refresh unavailable" message until an update succeeds. A run that has finished gets no automatic updates, neither does a snapshot saved to a file, and nothing is requested after the host closes the board. The Refresh button and successful updates stay as they are.

## Acceptance

- Pass the pinned board-refresh-retry check and the existing test suite offline.
- Add regression coverage in test/board-refresh-retry.test.mjs without changing verification rules.
