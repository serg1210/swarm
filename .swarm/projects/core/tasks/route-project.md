---
title: Carry the chosen repository through the whole contribution flow
outcome: The task, claim, pull request and credit all belong to the project the volunteer chose
feature: External repositories
status: blocked
size: L
paths: ["site/route-project.mjs", "site/cards.mjs", "site/first.mjs", "site/project-list.mjs", "site/help.mjs", "site/activity.mjs", "site/live.mjs", "site/story.mjs", "site/index.html", "test/route-project.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/route-project.test.mjs"]
---
## Goal

A project named core in another repository currently points back to serg1210/swarm. Connect the approved catalog to every board action. Keep Swarm as the package source only where appropriate.

## Prerequisites

Merge `core/publish-catalog`, `core/target-links`, `core/target-command`, `core/target-activity` before enabling this task.

## Acceptance

- Export routeProject(search, entries, runner) returning {repo,ref,command} from resolveTarget and targetCommand or null. Require a matching available entry with an open task. Never fall back to another repository.
- Use the composite key in the actual list, detail pane, task selection, deep links, preview, copy, Claude and Codex handoff, and GitHub targets. Include the repository when associating activity, cache entries, pull requests, receipts and agent credit. Preserve existing local links.
- Demonstrate two projects named core with the same task reference and PR number. Confirm unavailable or removed projects cannot start. Provide a fixture from share link through to the intended fork PR URL and isolated receipt totals.
- Keep the current layout, keyboard controls and reduced motion support. Update the import map for all changed page modules using the first 12 hex digits of their SHA-256 hash. Keep `test/site-modules.test.mjs` passing.
- Add regression coverage in `test/route-project.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
