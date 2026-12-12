---
title: Lead the homepage with one shareable fix before installation
outcome: See what a fix changes and preview that exact task without starting an agent
feature: Preview a fix
size: M
status: ready
paths: ["site/index.html", "site/first.mjs", "test/first-on-page.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-on-page.test.mjs"]
---
## Goal

Give a new volunteer a specific contribution to consider before setup. A maintainer
should be able to send five people five distinct links. Only the CLI can confirm
live availability, editable paths and checks. See docs/FIRST-CONTRIBUTION.md.
Leave the dashboard totals and freshness indicators to
[#107](https://github.com/serg1210/swarm/issues/107).

## Acceptance

- Place a labelled section with id="first-task" directly after the introduction,
  before the activity feed and installation. Replace the duplicate generic preview
  in #start. Keep the install steps, app tabs, existing project maps and their
  explicit join flow. Reuse the current snapshot and live updates without new requests.
- Export firstCard(projects, search = '', draw = 0) from site/first.mjs. Return
  escaped HTML for this section's contents. In render(), pass the live model's
  projects, location.search and one Math.random() draw retained for the page load.
  Update the import map as described in test/site-modules.test.mjs.
- Use only tasks in project.tasks with state 'o' and a full project/task ref that
  matches the project's id. Each half must match [a-z0-9][a-z0-9-]* in full.
  Prefer S, then M, then other sizes across all projects. In the smallest group
  use index floor(draw * count) in input order for draw in [0,1). Never mutate inputs.
- A single task query parameter selects that exact open ref regardless of size.
  Parse with URLSearchParams. Ignore other parameters. If the requested task
  becomes unavailable, is missing, invalid, blank or specified twice, explain why
  and offer a link to clear the selection. Never silently substitute another task.
  When the whole queue is empty, point to the project list. Neither empty state
  should offer a command. Show a useful fallback if the snapshot fails to load.
- Show the project name, task outcome (fall back to title), size, and a relative
  share link of the form ?task=core/trim. Provide a keyboard-accessible Copy button
  for the exact command below with the selected ref. Extend the existing data-copy
  handler to work outside #start and retain its clipboard fallback.

  ```
  npx github:serg1210/swarm first --repo serg1210/swarm --task core/trim
  ```

- Explain that preview checks availability without spending quota or making a claim.
  Starting is separate and may open a public PR. A page visit or copy never starts
  work, launches a native app, reserves a task or changes a schedule. Never take
  repository, options or commands from the URL. Keep the command readable on mobile.
- Add offline regression coverage in test/first-on-page.test.mjs. Keep existing tests
  passing. Check copy and the stale-link fallback manually in a browser.
