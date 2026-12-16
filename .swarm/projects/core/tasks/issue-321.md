---
title: "Show work still waiting for GitHub in the pre-run briefing"
outcome: "Volunteers see how many verified tasks are still local before starting more work."
status: "ready"
size: "S"
sourceIssue: "https://github.com/serg1210/swarm/issues/321"
paths: ["src/briefing.mjs"]
verify: ["node --test .swarm/projects/core/tasks/issue-321.test.mjs"]
---

Source issue https://github.com/serg1210/swarm/issues/321

## Goal
The CLI already counts held work in buildBriefing's waiting argument, but swarm brief prints only text. Add one short notice to that text so a volunteer can distinguish verified work still on this computer from submissions awaiting review. Keep the existing submission and retry policy.

## Acceptance
- For a positive safe integer waiting, add exactly one line to text using the format '1 task still local, awaiting GitHub' or '2 tasks still local, awaiting GitHub' with the actual count.
- Show the notice even when quota stops a run, submission is blocked, or another task is available. Keep counts for pull requests awaiting review separate.
- Omit the notice for zero, missing, negative, fractional, unsafe or nonnumeric counts.
- Preserve the existing briefing fields, waiting value, other text and step order. Do not change claims, spend quota or trigger submission.
