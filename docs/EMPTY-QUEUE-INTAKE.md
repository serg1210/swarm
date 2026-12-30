# Empty queue intake

When no task is ready, the planner can propose a contract for an eligible issue. A proposed task still needs review before publication. Only the published task can be claimed. A preview, proposal or held local change is excluded from submitted work.

## What a run does with nothing to claim

A run never ends at an empty queue while something can be planned.

1. It drafts a task from the highest-priority eligible issue. An issue that yields no task does not end the run: the next one is tried, three at most. An issue the agent declined is left alone for 7 days, unless the issue or the base changes, so daily runs move down the list.
2. When no task came of that, a maintainer's run tests the project. An agent looks for one defect and writes a check that fails on the current code. Swarm runs the check, files the finding as an issue with the proof quoted, and drafts its task in the same run. A volunteer's run files nothing, and a finding a maintainer closed is not filed again under the same title. Code that was tested and gave nothing is not tested again for 7 days, unless it changes.
3. When the test found nothing, or this code was tested in the last 7 days, a maintainer's run plans one step toward the project's `vision`. An agent gets the finished and unfinished tasks, the first unfinished milestone and the findings a maintainer closed, and writes a check for something the code does not do yet. Swarm treats it like a finding: it runs the check, files the step as an issue with the check quoted, and drafts its task in the same run for a maintainer to merge. Once a step is filed, or the agent finishes without one that can be filed, this machine plans none again for 7 days, unless the code changes. That holds when a maintainer closes the step, and its own task is still drafted. A project without a vision gets no step, and none is planned after a setup error, a changed base, a reached quota limit or a defect that was proved.
4. Testing and planning wait while five drafted tasks are open for the maintainer, or while an earlier finding or step is still open. A defect stays in the code until its fix merges, so a second test would file it again.

A board that cannot be read is not an empty one. Nothing is filed and no agent starts.

## Release checks

Run from a trusted checkout with Node 22 and Git.

```sh
node --test test/{boost-loop,empty-queue-refill,issue-tasks,issue-tasks-flow,refill-queue,stacked-reservations,issue-draft,briefing,import-issue,github-board,overlap-hold}.test.mjs
```

Use a shell with brace expansion. Check for an exhausted claim budget, stale issue content, existing task files, changed verification output and a competing draft branch. Confirm that a blocked contract stays blocked and its check file stays intact. An existing task branch needs reconciliation before another proposal for that issue.

## Operating limits

Issue discovery uses a snapshot. A source change after the final read can still race publication. Branch creation guards only that remote ref. A fork and the upstream repository can have separate refs. Review the source and scope again at acceptance.

The planner may select the same broad tracker again after a skipped attempt. On the #321 pilot, #228 ranked first and a planning agent selected the narrower item. The run required explicit selection and GitHub transport through a connector. The live example does not establish unattended scheduling or a throughput improvement.
