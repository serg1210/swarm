---
title: Give each volunteer a link to their own task
outcome: Five friends can each open a different task without typing a command
feature: First contribution
size: S
starterHours: 24
paths: ["src/pilot.mjs", "test/pilot-links.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pilot-links.test.mjs"]
---
## Goal

Make the five-person pilot easier to share with people who have never used a terminal.

## Acceptance

- In renderPilot for serg1210/swarm only, include the matching board URL on its own line for each slot, directly under its title. Keep each existing preview command.
- Use the exact task ref from the plan and preserve order. Never link other repositories to this board or include a start command.
- When there are fewer than five tasks, keep the shortage message. Include one link to the general browser check for people without a slot.
- Cover the change in `test/pilot-links.test.mjs`. Keep the existing suite green.
