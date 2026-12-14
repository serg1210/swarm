---
title: Say "1 agent" and "about 1 hour" in a project's pace facts
outcome: A project with one agent or a one-hour claim-to-merge time reads correctly in the Overview tab
feature: First contribution
size: S
paths: ["site/project-list.mjs","site/index.html","test/pace-facts-singular.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pace-facts-singular.test.mjs"]
---
## Goal

The Overview tab built by projectLayers in site/project-list.mjs (its pace facts list) always writes the plural, so a project whose pace has `agentsToday: 1` and `leadHours: 1` shows "1 agents merged work in 24 hours" and "Claim to merge: about 1 hours". Use the singular when the count is exactly one ("1 agent merged work in 24 hours", "Claim to merge: about 1 hour"). Keep every other count plural ("2 agents", "about 1.5 hours") and leave the other pace facts, the pace strip and the conditions for showing each line unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned pace-facts-singular check and the existing test suite offline.
- Add regression coverage in test/pace-facts-singular.test.mjs without changing verification rules.
