---
title: List every CLI command in the README command table
outcome: A reader finds every swarm command, with its limits, in the README
feature: Docs
size: S
paths: ["README.md","test/docs-readme-commands.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/docs-readme-commands.test.mjs"]
---
## Goal

The `## Commands` table in README.md is the only command reference in the docs, and it names about half of what `node bin/swarm.mjs --help` lists. Missing are `supply`, `brief`, `project`, `schedule`, `history`, `presence`, `readiness`, `pilot`, `lint`, `import-issue`, `new-task`, `reopen`, `recover`, `badge`, `release-notes`, `digest`, `practices`, `ci` and `review-status`. Two existing rows also stop short:

- `swarm boost --usd <n>` gives the $500 maximum. It leaves out the $0.25 minimum (`BOOST_MIN_USD` in src/boost.mjs) and `--unlimited`, which runs until the plan stops it.
- `swarm task begin` / `finish` leaves out `pulse` and `abandon`.

Add a row for each missing command, taking its purpose from the help text. (`supply` has none: it counts the ready starter tasks across the listed projects and suggests issues to import.) Closely related commands may share a row when each is written out as `swarm <command>` in backticks. Name only commands and options that the help lists. Say which commands are for maintainers, as the table already does, and which are for CI (`ci`, `review-status`). In the `boost` row state both dollar limits and `--unlimited`. In the `swarm task` row name all four actions.

Keep every row and link that is there now. Leave the rest of the README and the CLI unchanged.

## Acceptance

- Pass the pinned docs-readme-commands check and the existing test suite offline.
- Add regression coverage in test/docs-readme-commands.test.mjs without changing verification rules.
