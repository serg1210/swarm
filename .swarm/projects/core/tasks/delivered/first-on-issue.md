---
title: Offer a preview in new GitHub task logs
outcome: Check the exact task from GitHub before spending quota or making a public claim
feature: Preview a fix
size: S
status: ready
paths: ["src/board/github.mjs", "test/first-on-issue.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-on-issue.test.mjs"]
---
## Goal

Someone arriving at a newly published issue sees a direct run command. It also
assumes the target repository ships the Swarm CLI. Give them the same preview as
the [first contribution guide](../../../../../docs/FIRST-CONTRIBUTION.md), including
on a project adopting Swarm for the first time.

## Acceptance

- In GitHubBoard.sync, change only the instructions in newly opened task logs.
  Offer this single fenced command with the actual repository and full task ref.
  Keep the CLI source fixed even when the board belongs to another organization.

  ```
  npx github:serg1210/swarm first --repo example/widgets --task core/trim
  ```

- Use validateRepo from src/sponsor.mjs and the task ref rules of validateFirst
  in src/first.mjs, or equivalent validation. Reject invalid command arguments
  before posting that log. Never include a title, outcome or branch in the command.
- Explain that preview spends no quota and claims nothing. Starting separately
  with the command it prints may use quota and open a public pull request under
  the volunteer's account. Leave out direct run, start and schedule commands.
- Keep the canonical issue title, source file link, sync return value and existing
  rules for trusted logs, ready tasks and completion. Never rewrite old logs.
- Add offline regression tests in test/first-on-issue.test.mjs using a fake API.
  Keep existing tests passing. Changes to the board require two approvals.
