---
title: Show how many tokens a merged task costs in each project
outcome: Maintainers can see each project's tokens per merged task and how many receipts report them
feature: Vision to work
size: S
paths: ["src/ledger.mjs","test/ledger-tokens-per-task.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-tokens-per-task.test.mjs"]
---
## Goal

No Swarm command says how much progress a project gets from the tokens volunteers give it. `leaderboard` in src/ledger.mjs adds up `tokens` and `tasks` per project, but receipts that report no usage add 0 tokens and still count as tasks (20 of the 73 in this repository when this was written), so dividing the two gives a figure that is too low, and `renderLeaderboard`, which `swarm ledger` prints, shows neither.

Add two fields to every `byProject` entry. `tokenReports` is the number of valid receipts whose input and output token counts are both non-negative safe integers with a sum above zero, the rule `receiptImpact` in the same file uses. `tokensPerTask` is the average of those sums, rounded to a whole number, or `null` when no receipt reports any. In `renderLeaderboard`, add one line per project with merged work after the list of workers, for example "core: 248,989 tokens per merged task (46 of 65 report tokens)", or "docs: tokens not reported (4 merged)". Use thousands separators as shown and sanitize the project id like the other printed fields. A board without `byProject` must still render. Keep every other field, line and total unchanged.

## Acceptance

- Pass the pinned ledger-tokens-per-task check and the existing test suite offline.
- Add regression coverage in test/ledger-tokens-per-task.test.mjs without changing verification rules.
