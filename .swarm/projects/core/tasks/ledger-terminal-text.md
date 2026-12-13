---
title: Print other workers' handles as plain text in swarm ledger
outcome: A handle in a merged receipt cannot control the reader's terminal
feature: First contribution
size: S
paths: ["src/ledger.mjs","test/ledger-terminal-text.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-terminal-text.test.mjs"]
---
## Goal

A worker chooses their own handle, and renderLeaderboard prints it and each runner name exactly as signed. A handle with an escape sequence, a bidi override or a newline can retitle the terminal, hide text or fake extra ledger rows. Replace control and format characters in handles and runner names with spaces before printing, so each worker stays on one line. `src/history.mjs` already matches the same character class. Keep the data leaderboard returns, the column layout and the colors unchanged.

## Acceptance

- Pass the pinned ledger-terminal-text check and the existing test suite offline.
- Add regression coverage in test/ledger-terminal-text.test.mjs without changing verification rules.
