---
title: Show “1 task” and “1 worker” in project stats
outcome: The stats headline reads correctly for a project with one merge
feature: First contribution
size: S
paths: ["src/stats.mjs","test/stats-plural.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stats-plural.test.mjs"]
---
## Goal

renderStats and statsHtml always write "tasks" and "workers", so a new project's first merge shows "Swarm: 1 tasks merged by 1 workers" and "This week: 1 tasks merged". Use the singular for exactly one in the totals and weekly lines of both outputs, with the plural helper the module already has. Keep every other line and the plural wording unchanged.

## Acceptance

- Pass the pinned stats-plural check and the existing test suite offline.
- Add regression coverage in test/stats-plural.test.mjs without changing verification rules.
