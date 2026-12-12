---
title: Resolve a shared task link against approved projects
outcome: A shared task opens the intended repository even when another project has the same task name
feature: External repositories
status: ready
size: S
paths: ["site/target-links.mjs", "test/target-links.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/target-links.test.mjs"]
---
## Goal

Implement the following interface in `site/target-links.mjs` for the external repositories flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export resolveTarget(search, entries) for entries shaped {repo,project}. Read the task and optional projectKey parameters, where projectKey is owner/repo#project encoded by URLSearchParams. Return {repo,ref} for exactly one approved match. Validate both parts of the lowercase project/task ref.
- Legacy task-only links resolve exclusively to serg1210/swarm. Reject repeated keys, wrong projects and unknown repositories with null. Ignore arbitrary repo, runner and start parameters. Never choose a different task.
- Add regression coverage in `test/target-links.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
