---
title: Plan one step toward the vision when a run finds nothing else to do
outcome: A project with a vision and no open tasks or issues still gets a next task to claim
feature: Vision to work
status: blocked
deliveredBy: maintainer
size: M
after: ["next-step-prompt","draft-toward-vision","brief-current-milestone"]
paths: ["src/issue-tasks.mjs","src/cli.mjs","src/briefing.mjs","src/run-result.mjs","docs/EMPTY-QUEUE-INTAKE.md","test/next-step-run.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/next-step-run.test.mjs"]
---
## Goal

`planFromIssues` in src/cli.mjs is what a run does with an empty queue: it drafts a task from an issue, else a maintainer's run tests the project for a defect (`mayProbe`, `proposeFinding`). When neither gives anything, the run ends, so a project that has only a vision never gets a task.

Add a last attempt, in the same run, after a test for a defect that found nothing, or when that test may not run because this code was tested in the last 7 days. It runs the agent once with `nextStepPrompt` (src/next-step.mjs), giving it the finished tasks, the unfinished ones, the first unfinished milestone and the findings a maintainer closed. Treat the result like a finding: the agent writes the same two files (`found.test.mjs` and `.swarm-found.json`), `acceptFinding` checks it, Swarm runs the check, files an issue, and `proposeIssueTask` drafts its task in the same run for a maintainer to merge.

- Only for a project with a nonblank `vision`, and otherwise under the conditions of `mayProbe`: a maintainer's run, a readable board, room for a proposal and no open finding. Export this as `mayPlanStep(here, target)` from src/cli.mjs.
- When the agent finishes without a step that can be filed, do not plan one again for 7 days unless the code changes. As for a finding, an agent that stopped with an error leaves no hold. This hold is separate from the one for defects.
- Do not start it after a setup error, a changed base or a reached quota limit, or when a defect was filed.
- The issue keeps the hidden `swarm:found` mark, and its text calls it a suggested next step and does not use the word "defect". Its outcome has `step: true`, and `runResult('found', url, { step: true })` reports "Next step toward the vision filed: <url>"; the run command in src/cli.mjs passes `step` on, so a real run prints this line. Let `jobProgress` in src/briefing.mjs recognise this attempt's log lines, so the progress view follows it.
- The briefing starts such a run too: `gatherBriefing` passes `{ probe: true, step: true, title }` as the project's draft, `buildBriefing` keeps `step` in `next`, and its checklist says "Plan one step toward the vision" in place of "Test the project for one defect".

Describe the attempt in docs/EMPTY-QUEUE-INTAKE.md. Projects without a vision, volunteers' runs and everything before this attempt stay unchanged.

## Acceptance

- Pass the pinned next-step-run check and the existing test suite offline.
- Add regression coverage in test/next-step-run.test.mjs without changing verification rules.
