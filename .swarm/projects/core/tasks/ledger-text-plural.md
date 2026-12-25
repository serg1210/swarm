---
title: Say “1 task” and “2 tasks” in swarm ledger
outcome: The ledger in the terminal reads as plain English for one task and for many
feature: Ledger
size: S
after: ["ledger-tokens-per-task"]
paths: ["src/ledger.mjs","test/ledger-text-plural.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-text-plural.test.mjs"]
---
## Goal

renderLeaderboard in src/ledger.mjs, the text that `swarm ledger` prints, writes "1 verified task(s) from 1 worker(s)" in its first line and "1 task(s)" in every worker row, while `swarm ledger --markdown` already writes "1 verified task from 1 worker". Write "task" and "worker" for exactly one and "tasks" and "workers" for any other count, zero included, in the first line and in the rows. Pad the shorter word in the rows so the cost column still lines up when one worker has 1 task and another has 12. Keep the order, the colors, the amounts and the data that leaderboard returns unchanged.

## Acceptance

- Pass the pinned ledger-text-plural check and the existing test suite offline.
- Add regression coverage in test/ledger-text-plural.test.mjs without changing verification rules.
