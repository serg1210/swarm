---
title: Document every connector input and correct four wrong statements
outcome: An agent host can call each Swarm tool from the connector page without reading the source
feature: Docs
size: S
paths: ["docs/CONNECTOR.md","test/docs-connector-inputs.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/docs-connector-inputs.test.mjs"]
---
## Goal

docs/CONNECTOR.md lists every tool that src/mcp.mjs registers with its required arguments. Some optional inputs are not mentioned, and four statements differ from the code. Correct both, taking each fact from `TOOLS` in src/mcp.mjs.

Inputs to add, each by its exact name in backticks:

- `swarm_donate`: `runner`, `budget_usd`, `only_if_expiring_hours`, and `feature` and `milestone`, which narrow a boost.
- `swarm_read`: `limit`. `swarm_abandon`: `reason`. `swarm_invite`: `sources` and `scheduled`.

Statements to correct:

- `boost_usd` is called "a positive API-equivalent dollar budget up to $500". Anything under $0.25 is refused. Give both limits.
- "Delegate mode" says a job uses "a local Claude Code or Codex CLI". OpenCode works too.
- `swarm_tasks` "Lists open, claimed, done and unpublished tasks". A task can also be shown as `stuck` (too many rejected submissions), `blocked` (waiting for a task it builds on, or held by its maintainer), `draft` or `parked` (paused on this computer after repeated failures).
- `swarm_maintain` "excludes self-approval". It does approve this worker's own submission where the project sets `review.ownerMayApprove`.

Keep one table row per tool, the required arguments column, the section headings and the rest of the text. Do not change the code.

## Acceptance

- Pass the pinned docs-connector-inputs check and the existing test suite offline.
- Add regression coverage in test/docs-connector-inputs.test.mjs without changing verification rules.
