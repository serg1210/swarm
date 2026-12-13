---
title: "Let visitors copy a version checklist from the live board"
outcome: "On a phone or laptop I can copy the exact version I chose without signing in"
feature: "Copy a version checklist"
status: "blocked"
size: "S"
paths: ["site/project-list.mjs","site/index.html","test/checklist-copy.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/checklist-copy.test.mjs"]
---

Blocked until `core/checklist-text` is merged and its test passes. See [the rollout](../../../../docs/FIRST-DELIVERY.md).

## Goal

Finish the pilot. A visitor opens a project, chooses Versions and copies a checklist to paste
into a message. This should take one action from the version row, with no agent setup.

## Acceptance

- In the active `projectLayers` Versions tab, add a native button named **Copy checklist** to
  each nonempty version, including expanded rows. Use `versionChecklist(ms)` and the existing
  `button[data-copy]` listener in `site/index.html`. Give each button a distinct matching
  hidden code element. Escape its text. Empty versions have no button.
- After a successful write show Copied. On denied clipboard access reveal selectable plain text
  and tell the visitor how to copy manually. Never report success for a rejected write.
  Preserve keyboard focus, line breaks, and narrow layouts. Refresh from the current row on re-render.
- Test two different versions, re-render after one merge, and simulate clipboard rejection.
  Preserve setup, task links and contribution routing. Record a local keyboard and phone-width check.
  The owner will check the deployed build separately.
- Add regression coverage in `test/checklist-copy.test.mjs`. Refresh affected import-map hashes and run `node --test test/site-modules.test.mjs`.
