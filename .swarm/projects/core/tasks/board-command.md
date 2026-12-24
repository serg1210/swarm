---
title: Add swarm board to print the same status in the terminal
outcome: The terminal and the website always show the same picture of the project
feature: Observability
size: S
status: draft
after: "pages-full-read"
paths: ["src/board-print.mjs", "src/cli.mjs", "src/briefing.mjs", "docs/**", "test/**"]
---
## Status

Draft. `core/status-model` is merged. Held until `core/pages-full-read` merges: `swarm board` needs its `readStatusInput`, and the protected test has to be written against that reader.
It edits `src/cli.mjs`, which is in the stricter review tier: the submission needs two approvals.

## Goal

Give maintainers and volunteers the Status view without opening a browser.

## Acceptance

- New command `swarm board [--repo owner/name] [--json]` reads the status input, runs `buildStatus` and
  prints the summary line and the five sections, one row per item with its link.
- `--json` prints the raw `{ items, summary, warnings }`.
- `swarm brief` takes its "what is left" counts from the same result.
