---
title: Name a current-milestone task first in the briefing
outcome: The briefing names the task a run is most likely to take, the one that moves the current milestone
feature: Vision to work
size: S
after: ["draft-run-progress"]
paths: ["src/briefing.mjs","test/brief-current-milestone.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/brief-current-milestone.test.mjs"]
---
## Goal

`buildBriefing` in src/briefing.mjs lists a project's open tasks "in the order a run takes them", but it sorts only by feature momentum, then size, then name. A run (`pickWeight` in src/pick.mjs) also makes a task of the current milestone three times as likely. So with two small, otherwise equal tasks `app/alpha` (in no milestone) and `app/zulu` (in the current milestone), the briefing says "Claim task: Alpha" although the run most likely takes `zulu`, and the volunteer is shown work that does not move the milestone. `boostInputs[<project>].tasks` already lists the current milestone's tasks with their `ref`. Order the open tasks by the weight `pickWeight` gives them with that current milestone, heaviest first, then by `ref`. This changes `next`, the checklist and the `examples` of each project. For a project without a current milestone, momentum and size still decide. Keep the rest of the briefing unchanged.

## Acceptance

- Pass the pinned brief-current-milestone check and the existing test suite offline.
- Add regression coverage in test/brief-current-milestone.test.mjs without changing verification rules.
