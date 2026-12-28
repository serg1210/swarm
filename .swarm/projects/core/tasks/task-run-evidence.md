---
title: "Confirm that the chosen agent started this task"
outcome: "Volunteers can distinguish delivery to their computer from actual Claude Code or Codex work"
feature: "First verified task"
size: "M"
status: "draft"
after: ["approved-task-start"]
paths: ["src/connect.mjs","src/cli.mjs","src/worker.mjs","src/runners/claude.mjs","src/runners/codex.mjs","src/run-evidence.mjs","test/task-run-evidence.test.mjs"]
---
## Goal

Use the existing process output callback to recognize the first genuine task response as it arrives. Preserve final parsing, usage and failure reporting. Forward only a bounded status and attempt identity through a read-only local channel, independent of the consumed launch token. Preserve status while the task is active, expire it after completion and never expose streams or paths.

Keep the existing one-attempt execution path. Tag quota probes separately. Exclude synthetic or initialization messages, old attempts and other workers. Distinguish launch failure, held submission, release, checking and submitted PR. Keep existing signed public progress intact.

Use inert runners to verify the approved task body reaches the chosen process once. Test disconnected readers, terminal errors and wrong attempt credentials. No extra prompts or paid calls.

## Acceptance
Profile: behavior
- [Engineering E1 | task-1] Feed split Claude and Codex stream frames. Only genuine task work advances to running before exit. An HTTP response, claim, probe, synthetic message or stale event fails to do so.
- [Product P1 | review] Lose the start response and read status after one-shot pairing is consumed. Confirm the same attempt is recovered without triggering a second agent.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `task-run-evidence.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
