---
title: Replace fixed task counts in the pilot guide with live checks
outcome: An organizer can check capacity before inviting five volunteers
feature: Volunteer pilot
size: S
status: ready
paths: ["docs/PILOT.md"]
verify: ["node --test .swarm/projects/core/tasks/pilot-live-inventory.test.mjs"]
---
## Goal

The guide currently says nine tasks are open. That number changes whenever a volunteer submits work.

## Acceptance

- Update the section after “For the person running the pilot”. Include both commands on separate lines in a shell block. Use swarm supply --json and swarm pilot --repo serg1210/swarm --project core.
- Explain that the plan reserves nothing. When fewer than five previews are available, wait or replenish the queue. Keep the fork, independent review and participant privacy instructions.
- Remove the fixed nine-task claim. Leave the synthetic outcome example intact.
- Keep existing tests passing. Use offline fixtures only.
