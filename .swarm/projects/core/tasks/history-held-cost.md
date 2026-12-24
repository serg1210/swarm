---
title: Count the cost of held work once in swarm history
outcome: swarm history shows the quota a run used once, even when its work was held and submitted later
feature: First contribution
size: S
paths: ["src/history.mjs","test/history-held-cost.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/history-held-cost.test.mjs"]
---
## Goal

When a verified run cannot submit, the worker records a `held` history entry with the run's usage. When the outbox later submits that work, it records a `submitted` entry for the same repository and task with the same usage. `summarizeHistory` in src/history.mjs adds both, so `swarm history` reports $4.00 for a run that used $2.00. Count the cost of a held entry only when no later `submitted` entry exists for the same repository and task, in both the total and the runner's row. Keep counting held work that is never submitted, and keep the costs of separate runs, such as a failed run followed by a new run, as they are.

## Acceptance

- Pass the pinned history-held-cost check and the existing test suite offline.
- Add regression coverage in test/history-held-cost.test.mjs without changing verification rules.
