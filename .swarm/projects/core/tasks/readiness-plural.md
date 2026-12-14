---
title: Show “1 task” and “1 reviewer” in swarm readiness
outcome: swarm readiness reads “1 eligible small task with 1 declared reviewer” when there is one of each
feature: First contribution
size: S
paths: ["src/readiness.mjs","test/readiness-plural.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/readiness-plural.test.mjs"]
---
## Goal

`renderReadiness` in `src/readiness.mjs` always uses the plural. With one eligible starter and `--reviewers 1` the summary line reads "1 eligible small tasks with 1 declared reviewers. Live availability unknown." Use "task" and "reviewer" when the count is exactly 1, and keep the plural for 0 and for 2 or more. Leave everything else unchanged: the rest of the line, the other lines of the report and the `--json` output.

## Acceptance

- Pass the pinned readiness-plural check and the existing test suite offline.
- Add regression coverage in test/readiness-plural.test.mjs without changing verification rules.
