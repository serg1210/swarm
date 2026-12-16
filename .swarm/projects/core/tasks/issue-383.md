---
title: "Distinguish maintainer completions from verified worker submissions in GitHub task logs"
outcome: "A closed task log tells contributors whether a maintainer completed the task or a worker submission merged."
status: "ready"
size: "S"
sourceIssue: "https://github.com/serg1210/swarm/issues/383"
paths: ["src/board/github.mjs"]
verify: ["node --test .swarm/projects/core/tasks/issue-383.test.mjs"]
---

Source issue https://github.com/serg1210/swarm/issues/383

## Goal
When GitHubBoard.sync closes a finished task, use the task metadata to choose an accurate comment. The completed set already includes blocked tasks delivered by maintainers with retained checks. Keep that set authoritative. Change the comment only.

## Acceptance
- For a completed blocked task with deliveredBy set to maintainer, post exactly 'Done: a maintainer completed this task.'
- For a completed worker task, keep 'Done: a verified submission for this task was merged.'
- Close each finished log once. A second sync must leave the closed logs alone. A blocked task missing its retained test stays unfinished.
- Do not change claims, receipts, credit, status transitions or the completion rules.
