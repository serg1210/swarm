---
title: "Write one testable acceptance check per relevant role"
outcome: "Writers can specify what a volunteer must deliver without asking three agents to read the same task"
feature: "First verified task"
size: "M"
status: "draft"
paths: ["src/task-template.mjs","src/issue-draft.mjs","src/issue-tasks.mjs","src/import-issue.mjs","src/task-roles.mjs","docs/PROJECT-GUIDE.md","docs/ADOPTING.md","docs/PROTOCOL.md","test/task-role-brief.test.mjs"]
---
## Goal

Implement the three authoring profiles from the PRD in the existing Acceptance section. Provide a reusable parser over task text and verification step names. Preserve existing calls and the import path that starts incomplete. Teach the core authoring examples, issue generator and ready-file renderer. Keep the pilot rule explicitly local to Swarm core.

Use fixtures for one internal, one behavior and one interaction task. Confirm the existing worker, shell, connector and reviewer each receive the criteria once. No role assignment service, reviewer prompt changes or extra provider calls. Plugin packaging belongs to the maintainer in #536.

Keep legacy files readable and unrelated projects unchanged. Preserve the existing offline failing-test requirement for automated drafts.

## Acceptance
Profile: behavior
- [Engineering E1 | task-1] All three profiles survive a hand-written and generated task round trip with stable IDs and evidence. Issue text cannot inject a profile or executable check.
- [Product P1 | review] Draft an internal read optimization and a new recovery control. Confirm the first needs one check and the second shows all three without duplicating the goal.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `task-role-brief.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
