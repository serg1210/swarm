---
title: Read issue labels such as good-first-issue as words
outcome: An issue labelled good-first-issue is suggested as a good first issue, and in-progress issues are left out
feature: First contribution
size: S
paths: ["site/discovery.mjs","site/index.html","test/discovery-label-words.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/discovery-label-words.test.mjs"]
---
## Goal

`opportunities` in site/discovery.mjs picks "Suggested starting points" for a public repository from its issue labels. It only matches labels written with spaces, so `good-first-issue` and `help-wanted` count as plain open issues and `in-progress` issues are still suggested. It also matches "bug" inside other words, so a `debugger` label is shown as a bug report and ranked first. Read `-` and `_` in a label as spaces, and match "bug", "crash" and "regression" only as whole words. Keep the scores, the reasons, the three-item limit and the other filters unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned discovery-label-words check and the existing test suite offline.
- Add regression coverage in test/discovery-label-words.test.mjs without changing verification rules.
