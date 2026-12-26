---
title: "Bind a connected start to the task the volunteer previewed"
outcome: "A volunteer authorizes only the shown revision and spends quota at most once per start"
feature: "First verified task"
size: "M"
status: "draft"
paths: ["src/connect.mjs","src/first.mjs","src/cli.mjs","src/start-intent.mjs","test/approved-task-start.test.mjs"]
---
## Goal

Add a capability-negotiated read-only preview and a single-use start to the paired host for both device and task modes. Bind the repository ID, task, base, login, runner, effective limits and expiry locally. Pass the approved base to first. Keep initial pairing, other guided runners, preview-only CLI and existing trust checks working. Decline unsupported automatic starts safely.

Deduplicate before any paid preflight across tabs and authorizations for one host and selection. Maintain attempt state separately from the consumed start permission, available to the local status reader. No raw instructions from the page. Do not add a new cloud service or change claim authority.

Test wrong origin, token, host, runner and repository, expired links, edited limits, unavailable prerequisites, claim loss and lost replies. A valid preview never claims, writes publicly or calls a model.

## Acceptance
Profile: behavior
- [Engineering E1 | task-1] Two simultaneous approvals followed by replay after busy clears yield one paid preflight at most, one claim attempt and one task dispatch on success.
- [Product P1 | review] Change the base or login after preview. Confirm zero task dispatches and an explicit request to preview the selection again.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `approved-task-start.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
