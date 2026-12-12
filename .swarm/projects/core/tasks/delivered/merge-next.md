---
title: Offer the maintainer a second issue after a manual merge
outcome: A maintainer who liked a contribution knows how to request the next fix
feature: Review and return
size: S
status: ready
paths: ["src/cli.mjs", "test/merge-next.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/merge-next.test.mjs"]
---
## Goal

When a maintainer accepts a fix, give them a short, optional way to turn a
different issue into the next task. Keep automated runs quiet.

## Acceptance

- In the `merge` command in `src/cli.mjs`, append one optional suggestion
  after a successful manual merge. Mention the merged project id, a different
  issue, a reviewer and `swarm new-task --help` once on the same line.
  Example for `demo/fix` — "Another fix for demo? Choose a different issue
  and a reviewer. See swarm new-task --help." Keep issue content, titles,
  usernames and URLs out of the hint.
- Suppress the hint for `--json`, `--dry-run`, refused or failed merges,
  `maintain` and all automatic passes. Keep the shared merge path, existing
  checks, exit codes and other output intact.
- Only print guidance. Do not read stdin, call another command, contact
  anyone, create a task or record a repeat request. The maintainer must
  explicitly choose the next issue.
- Add offline regression coverage in `test/merge-next.test.mjs`. The
  protected test exercises the CLI on a temporary Git board.
