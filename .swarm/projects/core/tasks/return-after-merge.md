---
title: Show a returning volunteer their merged work and how to preview another task
outcome: See what your own worker shipped and decide whether to contribute again
feature: Review and return
size: S
status: ready
paths: ["src/cli.mjs", "src/ledger.mjs", "test/return-after-merge.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/return-after-merge.test.mjs"]
---
## Goal

Submitting a PR and shipping it are separate moments. When a volunteer checks
the merged ledger, show a concrete result and a choice about contributing again.

## Acceptance

- Append a short personal note to plain-text `swarm ledger` after the
  leaderboard. Show one merged `project/task` reference from the latest
  matching receipt by timestamp, even if it falls outside the 20 recent rows.
  The timestamp records signing time. Do not claim it is the merge time.
- Use the same date-filtered `readLedger` entries as the leaderboard. Require
  `valid === true`, kind `receipt`, and an exact signer id match with the
  current `loadIdentity()`. Ignore invalid dates and noncanonical refs
  (both ids must match `^[a-z0-9][a-z0-9-]*$`). Handles can be shared.
  With no identity or match, show no note. Never create a key.
- Offer `swarm first` as a preview for the volunteer's configured selection
  and `swarm schedule` as an optional way to inspect timer instructions.
  Do not promise more open work or a specific repository. Use literal command
  names and never append repository, task or contributor text to a command.
- This is display only. Leave `--json`, `--markdown`, `--out`, shared
  leaderboard data and automated flows unchanged. No new network calls, prompts,
  spending, scheduling or writes. Add tests in `test/return-after-merge.test.mjs`.
