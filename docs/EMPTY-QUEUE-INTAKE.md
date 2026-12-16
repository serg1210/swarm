# Empty queue intake

When no task is ready, the planner can propose a contract for an eligible issue. A proposed task still needs review before publication. Only the published task can be claimed. A preview, proposal or held local change is excluded from submitted work.

## Release checks

Run from a trusted checkout with Node 22 and Git.

```sh
node --test test/{boost-loop,issue-tasks,issue-tasks-flow,refill-queue,stacked-reservations,issue-draft,briefing,import-issue,github-board,overlap-hold}.test.mjs
```

Use a shell with brace expansion. Check for an exhausted claim budget, stale issue content, existing task files, changed verification output and a competing draft branch. Confirm that a blocked contract stays blocked and its check file stays intact. An existing task branch needs reconciliation before another proposal for that issue.

## Operating limits

Issue discovery uses a snapshot. A source change after the final read can still race publication. Branch creation guards only that remote ref. A fork and the upstream repository can have separate refs. Review the source and scope again at acceptance.

The planner may select the same broad tracker again after a skipped attempt. On the #321 pilot, #228 ranked first and a planning agent selected the narrower item. The run required explicit selection and GitHub transport through a connector. The live example does not establish unattended scheduling or a throughput improvement.
