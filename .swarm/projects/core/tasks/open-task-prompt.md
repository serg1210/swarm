---
title: "Open the approved prompt on click and follow the verified PR"
outcome: "A connected volunteer starts Claude Code or Codex once and sees which task the agent received"
feature: "First verified task"
size: "M"
status: "draft"
after: ["task-run-evidence","task-role-brief","connect-names-needs","blocked-keeps-connection"]
paths: ["site/index.html","site/project-list.mjs","site/join-project.mjs","site/join-launch.mjs","site/join-confirm.mjs","site/task-prompt.mjs","test/open-task-prompt.test.mjs"]
---
## Goal

Extend the existing task panel on the current page after reconciling #531. Keep mobile, setup return, manual free preview and legacy runners working. Show the local selection, outcome, role checks when present, permissions and actual limits. A single explicit click opens the task prompt immediately and sends the bound start. Keep private host instructions out of the page.

Use the attempt channel for progress. After 60 seconds without evidence show an unconfirmed state with a safe next action. Distinguish the matching PR, verification of its current head and signed merge credit. Preserve existing behavior for unpaired links. Keep the pilot opt-in and coordinate release evidence with #152.

Test unavailable work, blocked local access, expired pairing, mobile fallback and old clients. Never place prompts or private credentials in a sharing link. Run the site module tests.

## Acceptance
Profile: interaction
- [Engineering E1 | task-1] In a scripted page, two tabs, a 202, stale progress and a lost reply cause one dispatch and no false Running. The current attempt’s runner event advances the state.
- [Product P1 | review] Try both providers from an exact task link. Confirm no automatic start on return from setup and a single click to launch. Replace the PR head and confirm verification resets.
- [Design D1 | review] Navigate by keyboard at 320 px width. Confirm visible focus, announced errors and recovery without losing the task. Inspect a hostile task title as plain text.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `open-task-prompt.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
