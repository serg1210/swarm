---
title: Count runs that could not start apart from tasks that failed
outcome: swarm history shows blocked runs as blocked, so a signed-out week does not read as seven failed tasks
feature: Observability
status: blocked
deliveredBy: maintainer
size: S
after: "history-held-cost"
paths: ["src/history.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/history-blocked.test.mjs"]
---
## Goal

A run whose agent cannot start (signed out, or the CLI failed before the model answered) is
written to the history as
`status: "failed"` with `setup: true`. `swarm history` adds it to the failed count, next to
tasks an agent worked on and did not pass. A volunteer whose login lapsed sees "7 failed" after a
week and blames the tasks or the tool. Nothing was attempted on those days: count them apart.

## Acceptance

- In `summarizeHistory(entries)` in `src/history.mjs`, an entry with status `failed` and
  `setup: true` counts as blocked and not as failed, in the totals and in its runner's row of
  `byRunner`. Costs are summed as before.
- The count is returned as `blocked`, in the totals and in a runner's row, only where it is above
  0, the way `costEstimated` is there only when it applies. A summary with no blocked run is
  exactly what it is today: the check of the delivered task `core/history-command` pins that
  shape and cannot be changed.
- `swarm history --json` prints that summary, so it carries `blocked` when there is one.
- `swarm history` (text):
  - The first line reads `Donated: <n> submitted, <n> failed, <n> blocked, <cost> API-equivalent
    quota used.` The ` <n> blocked,` part is there only when the count is above 0; with 0 the
    line is unchanged.
  - Each runner's line follows the same rule: `  <runner>: <n> submitted, <n> failed, <n>
    blocked, <cost>`.
  - Under `Most recent`, an entry with `setup: true` shows `blocked` where its status would
    show `failed`.
- Add unit tests under `test/`.
