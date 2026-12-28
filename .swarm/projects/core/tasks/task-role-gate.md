---
title: "Detect missing role checks before a ready task reaches volunteers"
outcome: "A maintainer sees the precise missing evidence and can repair the task before publication"
feature: "First verified task"
size: "M"
status: "draft"
after: ["task-role-brief"]
paths: ["src/lint.mjs","src/cli.mjs","src/task-role-policy.mjs","test/task-role-gate.test.mjs"]
---
## Goal

Compare core tasks against the trusted base in CI. Validate new and promoted ready tasks with code paths, including default status, inherited paths, automatic issue drafts and changed ready contracts. Use the shared parser. Make the check available in authoring lint. Start in advisory mode with a tested enforcement mode controlled by trusted policy. Coordinate shared CLI edits after the start work.

Check the outcome, applicable profile, unique role and criterion IDs, nonempty behavior and evidence. Resolve Engineering to a named protected check. Maintainers own relevance and sign-off. Other repositories, unchanged tasks and docs-only changes remain unaffected. Do not rewrite historical tasks or change submission quorum.

Exercise duplicate criteria, a missing pinned file, unknown profiles, blank outcome and unbound test names. Warnings alone cannot be reported as enforcement. Activate only after #536 plugin parity and pilot approval.

## Acceptance
Profile: interaction
- [Engineering E1 | task-1] A new implicit-ready interaction missing Design fails in enforcement mode. A valid corrected file passes. Editing the candidate policy cannot bypass trusted checks.
- [Product P1 | review] Try a draft with an absent check. It stays editable. Promote it and confirm a message naming the file, missing role and one repair example.
- [Design D1 | review] Read a failing CLI result without color. Confirm it identifies the required edit and clearly distinguishes a warning from a blocked publication.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `task-role-gate.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
