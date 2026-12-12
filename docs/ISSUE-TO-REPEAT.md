# From one GitHub issue to a second request

## Decision

Test whether a maintainer outside this repository asks for more work within seven
days of accepting a first verified contribution from an outside volunteer. Start
with one public repository, a small bug with a reproducible offline check and a
reviewer who has opted in. Ask the maintainer for permission before preparing a PR.
Help them scope the first task by hand while the tooling is being built.

Swarm already discovers eligible issues, previews a specific task, checks claims
again at start, verifies changes and records merged receipts. Keep GitHub and the
existing CLI as the source of truth. The page can suggest an issue from its last
snapshot. Only the live board can establish whether it is still available.

## Work that can start independently

| Task | What changes for the user |
| --- | --- |
| [first-on-page](../.swarm/projects/core/tasks/first-on-page.md) | A volunteer sees a small fix before setup and can share a link to that exact task. |
| [first-on-issue](../.swarm/projects/core/tasks/first-on-issue.md) | A new GitHub task log offers the same preview and separate start. |
| [adopt-preview](../.swarm/projects/core/tasks/adopt-preview.md) | A maintainer pastes a repository URL and inspects eligible issues and proposed checks. |
| [issue-draft](../.swarm/projects/core/tasks/issue-draft.md) | A maintainer turns one issue into a draft with a human-written goal, scope and protected test. |
| [review-target](../.swarm/projects/core/tasks/review-target.md) | The maintainer can publish an agreed reviewer and response target with a task. |
| [merge-next](../.swarm/projects/core/tasks/merge-next.md) | A successful manual merge offers the maintainer a way to request the next fix. |
| [return-after-merge](../.swarm/projects/core/tasks/return-after-merge.md) | A returning volunteer sees their merged work and can opt into another preview. |
| [pilot-outcomes](../.swarm/projects/core/tasks/pilot-outcomes.md) | A pilot lead can count successes, drop-offs and repeat requests locally. |

Start with `first-on-page` and `adopt-preview` in parallel. A third volunteer
can take `issue-draft`. The two CLI changes after a merge touch separate
commands. If another change to src/cli.mjs lands first, refresh the base and
rerun checks. Work on the board and project loader requires two approvals.

To inspect a task, use the existing preview with its full reference.

```sh
npx github:serg1210/swarm first --repo serg1210/swarm --task core/first-on-page
```

Check the paths and tests in the preview. Only use the separate start command
if you want to spend quota and potentially open a public PR on that revision.

## Where the open GitHub issues fit

Use these tracking issues to coordinate work across tasks. Completing one task
leaves the broader issue open for its remaining acceptance checks.

| Tracking issue | Division of work |
| --- | --- |
| [#104 Pilot handoff](https://github.com/serg1210/swarm/issues/104) | The live shortlist and voluntary reports belong to #104. Use first-on-page for the individual link and pilot-outcomes for the offline totals. |
| [#105 Issue import](https://github.com/serg1210/swarm/issues/105) | The importer reads one issue in an existing project and guards against overwrites. Use issue-draft for the next step once a maintainer supplies scope and an offline test. |
| [#106 Listing readiness](https://github.com/serg1210/swarm/issues/106) | adopt-preview and adopt-kit help a new owner prepare one pilot fix. The three-task check, offline run, consent and fork trial apply before public listing. |
| [#107 Public dashboard](https://github.com/serg1210/swarm/issues/107) | Keep first-on-page and its exact task links when adding dashboard totals and freshness. The return-after-merge task only changes a volunteer's local ledger view. |

## Order of integration

The following files start with status `blocked`. A maintainer checks the linked
prerequisites and the protected examples against the merged interfaces, then
changes only the applicable status to `ready` in a reviewed PR. The issue sync
workflow opens each log then. Keep these out of live milestones until promotion
because the current milestone renderer can display blocked work as open.

| Follow-up | Promote after | Delivered outcome |
| --- | --- | --- |
| [adopt-kit](../.swarm/projects/core/tasks/adopt-kit.md) | adopt-preview, issue-draft, review-target | One reviewable setup proposal for a maintainer to submit in their repository. |
| [adopt-page](../.swarm/projects/core/tasks/adopt-page.md) | first-on-page, adopt-preview | An Add my repository entry point copies the local discovery command. |
| [review-due](../.swarm/projects/core/tasks/review-due.md) | review-target, first-on-page | The page shows the review target before work and flags waiting submissions locally. |

## Boundaries and release checks

- A browser link selects a task, never a runner, a budget or a start. If a selection
  is stale, offer a fresh choice. Preserve the explicit revision check and claim
  protocol in [the first contribution design](FIRST-CONTRIBUTION.md).
- Keep read-only issue discovery separate from [sponsored local work](SPONSOR-WORK.md).
  Imported issues are leads. Their titles, comments and suggested commands confer
  no permission to run code. An adopting owner reviews scope, test, CI and project
  rules before publishing. The first setup proposal stays in draft until that review.
  Start with JavaScript projects that use npm test and can run offline. This gives
  the draft a concrete test format. Expand after the first owner completes setup.
- Review targets describe when someone intends to respond. They give no approval
  rights and change no quorum, claim, verification or merge rule. Do not promise a
  response without an agreement. Pause outreach when there is no reviewer.
- Leave existing task logs, recurring schedules, release snapshots and contributor
  identities alone. No background notifications, automatic publication or analytics
  service. Every change includes offline regression tests. Run the task-specific
  protected test in addition to the normal project suite when implementing it.

## Decision after the pilot

Use the [first five volunteers](FIRST-CONTRIBUTION.md) to diagnose setup and
verification. Give each a distinct open task and a reviewer. Aim for four unaided
previews, three verified PRs and two independent merges within 24 hours of submission.
Respect declines. Record active maintainer minutes separately from elapsed wait.
Aim for less than five minutes of maintainer time reviewing the proposed setup.

Then repeat on the external project. Record a second request only when its
maintainer explicitly selects a different issue after the first merge. Count one
result per repository. Keep incomplete seven-day windows separate. An automatic
prompt, pre-existing backlog or second signing key proves no repeat demand.
If setup stalls, observe the failing step. If good work waits, lower intake and
schedule review. If nobody requests a second fix, ask what the first one cost them
before expanding outreach. These thresholds are proposed experiments.
