---
title: Point Claude Code and Codex previews at the selected repository
outcome: Preview one exact task on the correct project without spending quota
feature: External repositories
status: ready
size: S
paths: ["site/target-command.mjs", "test/target-command.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/target-command.test.mjs"]
---
## Goal

Implement the following interface in `site/target-command.mjs` for the external repositories flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export targetCommand({repo, ref, runner}) for an approved choice. Support claude and codex. Return the literal command npx github:serg1210/swarm first --repo OWNER/REPO --task PROJECT/TASK with the actual target and no other flags. Swarm is the package source. The selected repository is the work destination.
- Return null on malformed arguments. Accept only GitHub slugs and strict lowercase task refs. Reject extra options, URL credentials, newlines and shell syntax. A preview must never include a start command, even for Codex.
- Add regression coverage in `test/target-command.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
