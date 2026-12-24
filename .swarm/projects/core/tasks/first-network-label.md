---
title: Show the network setting in every task preview
outcome: Volunteers can see whether verification will need the network before they start
feature: Volunteer pilot
size: S
status: ready
paths: ["src/first.mjs", "test/first-network-label.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/first-network-label.test.mjs"]
---
## Goal

The first command returns a network flag in JSON. In the terminal, an offline project leaves a volunteer guessing.

## Acceptance

- In renderFirst, show the exact text “Verification network off” for a task with network false. Retain the existing network access warning for true.
- Keep the start command unchanged. Empty queues and missing network settings must never be described as offline.
- Keep JSON output and the preview-only behavior unchanged.
- Add regression coverage in test/first-network-label.test.mjs.
- Keep existing tests passing. Use offline fixtures only.
