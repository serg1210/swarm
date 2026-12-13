---
title: "Turn one version into a pasteable Markdown checklist"
outcome: "I can share exactly what a version promises and which tasks have merged"
feature: "Copy a version checklist"
status: "ready"
size: "S"
paths: ["site/checklist.mjs","test/checklist-text.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/checklist-text.test.mjs"]
---

## Goal

A volunteer wants to send a teammate the scope of a single version. Build the text for the
[checklist pilot](../../../../docs/FIRST-DELIVERY.md). The next task connects it to the board.

## Acceptance

- Export `versionChecklist(ms)` from a dependency-free browser module `site/checklist.mjs`.
  Take a single milestone from `liveProject`. Return an empty string for absent or empty task lists.
- Emit the title prefixed by `## `, the benefit when present, one blank line, then one Markdown checkbox
  per task in milestone order. Each line has the task ref, an em dash and its outcome or fallback title.
  Use LF with no trailing newline. Keep every row, including unavailable or blocked work.
- Only live state `m` or snapshot state `done` counts as checked. A claim or PR is still open.
  Omit ETAs, ship claims, identities and unrelated work. Collapse embedded whitespace to single spaces,
  trim fields and leave the input untouched. The board will treat the whole result as plain text.
- Add regression coverage in `test/checklist-text.test.mjs`.
