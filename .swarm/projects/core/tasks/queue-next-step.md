---
title: Give volunteers a useful next step when all work is taken
outcome: Find a pull request to read when every task is taken
feature: First contribution
size: S
paths: ["site/cards.mjs", "site/index.html", "test/queue-next-step.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/queue-next-step.test.mjs"]
---
## Goal

A disabled button leaves someone who wants to help at a dead end. Use the existing
task data in projectLayers to point to a pull request awaiting review or to the
maintainer guide. Keep the current action when a task is available.

## Acceptance

- In the project header before the first details layer, when no open tasks remain,
  link to the first in-review task with a usable HTTPS pull request URL. Name the
  action "Read pull request" and include its number. Skip invalid URLs.
- If none is available, link to https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md
  with the words "Add a task". Never launch an agent or change an explicit selection.
- Keep the existing disabled state and escape text.
- After your last edit to `site/cards.mjs`, update its import-map entry in `site/index.html`
  (`./cards.mjs?v=<hash>`) to the first 12 hex characters of the file's SHA-256:
  `node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync('site/cards.mjs')).digest('hex').slice(0,12))"`.
  `node --test test/site-modules.test.mjs` fails until it matches.
- Add regression coverage in `test/queue-next-step.test.mjs`. Keep existing tests passing.
