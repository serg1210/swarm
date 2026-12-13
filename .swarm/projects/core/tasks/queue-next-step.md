---
title: Give volunteers a useful next step when all work is taken
outcome: Find a pull request to read when every task is taken
feature: First contribution
size: S
paths: ["site/project-list.mjs", "site/index.html", "test/queue-next-step.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/queue-next-step.test.mjs"]
---
## Goal

When no task is open, the Contribute tab of the project details pane says "No open task right
now" and links to the list of all pull requests. Point the visitor at one concrete change waiting
for review instead, or at the maintainer guide when nothing is waiting. The page renders
`site/project-list.mjs`; the older `projectLayers` in `site/cards.mjs` is not on the page.

## Acceptance

- In `projectLayers(p, { active: 'Contribute' })` from `site/project-list.mjs`, when no open task
  is available and the visitor did not pick one, link to the first task in review (state `r`)
  whose `pr.n` is a positive safe integer. The link goes to
  `https://github.com/serg1210/swarm/pull/<n>` and reads `Read pull request #<n>`. Skip tasks
  without a valid number. Build the URL from the number only, never from `pr.url`.
- If no task is in review, link to https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md
  with the words "Add a task".
- Keep the rest of the empty state: the sentence about finding a small bug, missing test or
  refactor to suggest. When a picked task has closed, keep "Your task is no longer open." and the
  "Use any open task" button. When a task is open, the Contribute tab is unchanged.
- Never start an agent or change the visitor's selection from these links. Escape all text.
- After your last edit to `site/project-list.mjs`, update its import-map entry in
  `site/index.html` (`./project-list.mjs?v=<hash>`) to the first 12 hex characters of the file's
  SHA-256:
  `node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync('site/project-list.mjs')).digest('hex').slice(0,12))"`.
  `node --test test/site-modules.test.mjs` fails until it matches.
- Add regression coverage in `test/queue-next-step.test.mjs`. Keep existing tests passing.
