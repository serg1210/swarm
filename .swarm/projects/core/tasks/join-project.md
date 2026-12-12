---
title: Make Contribute start the selected task in one click after setup
outcome: A configured volunteer starts real work and sees confirmation or a clear recovery step
feature: One-click contribution
status: blocked
size: L
paths: ["site/join-project.mjs", "site/cards.mjs", "site/first.mjs", "site/project-list.mjs", "site/help.mjs", "docs/INSTALL.md", "site/index.html", "test/join-project.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/join-project.test.mjs"]
---
## Goal

The live path copies a preview or tries an app link. A change of focus is insufficient evidence that a worker started. Deliver the first visit, return visit and blocked-browser paths on the deployed board.

## Prerequisites

Merge `core/route-project`, `core/join-launch`, `core/join-confirm`, `core/join-resume` before enabling this task.

## Acceptance

- Export async contribute(saved, rows, authorized, launch) for normalized rows. Use resumeSelection and makeLauncher. Return an object with state unavailable, setup, sent or fallback. Call the provided launcher only for an authorized match.
- Wire a single primary action to the supported installed runner, including the selected repository and task. Implement the actual launch adapter. A manual copy action is recovery only. Check availability again before starting. Keep explicit quota and public posting consent. Preserve runner permission prompts. No automatic scheduling. First-time visitors get guided setup and return to their original choice.
- Handle missing apps, denied deep links, Codex, mobile handoff, sign-in, expired tasks and rapid repeat clicks. Show actionable fallback and verify running or submitted only via joinState with real evidence. Include the resulting PR link. Document tested support and remaining setup requirements.
- Keep the current layout, keyboard controls and reduced motion support. Update the import map for all changed page modules using the first 12 hex digits of their SHA-256 hash. Keep `test/site-modules.test.mjs` passing.
- Add regression coverage in `test/join-project.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
