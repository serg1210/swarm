# Running a first-contribution pilot

See [current launch evidence and remaining checks](LAUNCH-EVAL.md).

## Keep work moving

Every ready task is immediately eligible for automatic selection. Pilot links are
suggestions. Recheck availability when someone starts. If the queue empties, offer
to review an open change or find one small fix, missing test or refactor. Check for
duplicates first and include evidence and a test. A draft can become a task through
the normal maintainer process. An unattended run never invents work.

## Design

A pilot starts with a maintainer and five separate small tasks. The board is the
source for available work. Only volunteers can start a run. A successful test or
a recorded receipt alone cannot tell us how many people got stuck during setup.

| Work | Contract | Evidence |
| --- | --- | --- |
| [#104](https://github.com/serg1210/swarm/issues/104) | Match up to five distinct tasks to copyable previews. Score voluntary reports locally. | Five previews against one board, no claims, and a short-queue test |
| [#105](https://github.com/serg1210/swarm/issues/105) | Import an issue as a draft in a maintainer checkout. No executable input from the issue. | A draft stays off the queue, even if the title resembles frontmatter |
| [#106](https://github.com/serg1210/swarm/issues/106) | Check another checkout locally before requesting a listing. | Separate repository test plus owner, reviewer, offline and fork evidence |
| [#107](https://github.com/serg1210/swarm/issues/107) | Show signed results and current opportunities on the project page. | Snapshot and live states, including incomplete usage |
| [#94](https://github.com/serg1210/swarm/issues/94) | Make each personal invitation a volunteer decision. | Interactive connector test and an unattended no-op |

The first cohort uses [the five starter tasks](https://github.com/serg1210/swarm/issues/95)
from #95 through #99 if still free. A preview is a suggestion, never a reservation.
Replace unavailable tasks before inviting more people. No analytics service,
contact list or new permissions are required. Work remains subject to normal
verification and review. Publish to a second repository only with its owner's consent.

## Set up five previews

From a terminal with Node 20+, Git and an authenticated GitHub CLI, run

```sh
npx github:serg1210/swarm pilot --repo serg1210/swarm --project core
```

Give each volunteer a different preview command. The command reads the board
and updates the local mirror. It uses no agent quota and sends no invitations.
If a slot disappears, run the plan again and pick an unused task. The suggested
start command binds the task to the revision the volunteer previewed. Starting
can spend quota and create public GitHub activity. A volunteer can decline.

A short invitation you can personalize is “Could you try one small open-source
task with Swarm? Previewing is free. You decide whether to run your agent and
open a public PR. I’d like to hear where you get stuck, even if you stop early.”

Ask for one [public pilot report](https://github.com/serg1210/swarm/issues/new?template=pilot-report.yml)
per volunteer. Do not collect names, conversation logs or credentials. Verify
each public pull request's author, task and passing Swarm check at the submitted
commit. Keep a local JSON file outside the repository. For example, these two
illustrative rows show the format for a verified run and a blocked participant.

```json
{
  "attempts": [
    {"slot": 1, "unaided": true, "startedAt": "2026-12-01T09:06:00Z",
     "verifiedPrAt": "2026-12-01T09:14:00Z", "minutes": 14,
     "verifiedPR": "https://github.com/example/demo/pull/1"},
    {"slot": 2, "unaided": false}
  ],
  "adoptions": []
}
```

Use slots 1–5, one per volunteer. Mark unaided only for a successful unassisted
preview. For a confirmed PR record its canonical URL, start time and passing check
time in UTC. Omit the link and check time if unverified. The optional
`minutes` field measures the longer journey from the first
visit through the first passing check, including queue time. Run
`swarm pilot --reports /path/to/reports.json` to summarize confirmed results
locally. The same attempts can feed [the repeat-request study](ISSUE-TO-REPEAT.md). This trusts the organizer's checks and performs no network lookup.
Continue when all five report, four preview unaided and three reach verified
PRs. Otherwise address the most common blocker before inviting more people.

## Why one task first

Give a new volunteer one small, verifiable change to consider and a separate action to
start it. Keep the normal donation loop for people who want to help on several fronts.
When the queue runs low, a new volunteer can install successfully and find nothing
small to try. The [original pilot](PILOT.md) needs enough ready tasks for each participant.

## What we borrowed

- [GitHub's first contribution guide](https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-open-source)
  starts with work a maintainer has identified for outside help. Recommend an open
  task from the volunteer's selected projects, with small tasks first.
- [GitHub's agent guidance](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results)
  calls for clear scope, files and acceptance criteria. Show the editable paths and
  checks in the preview. Pin a test outside the worker's write scope for each new task.
- [OpenHands](https://docs.openhands.dev/openhands/usage/cloud/github-installation)
  separates working on a specific issue from working on the resulting pull request.
  Keep a single-task start separate from reviewing, merging and flushing queued work.

## Contract

1. `swarm first` reads the normal repository mirror and live board. It can update the
   local cache. It creates no identity, claim, fork or schedule and calls no agent.
   Show the task, outcome, size, paths, checks, destination and what becomes public.
   Support `--json`, project selection and a specific task. Explain an empty queue.
2. The suggested command includes the repository, full task reference and base commit.
   On start, resync and require those three to match. Stop on an unavailable task,
   failed quota check, missing sandbox, access failure or lost claim. Use the normal
   worker for one attempt. Preserve verification, signing, review rules and recovery
   of a verified submission after connectivity loss.
3. Do not add a scheduler, automatic project switching, third-party publication or
   tracking. A preview is a point-in-time recommendation. Another worker can claim it.
4. Check login before pairing and again at start. Check Codex limits at both
   steps. Check the latest fresh local sample and request account limits without
   starting a turn. Respect a refusal from either source. Only an explicit
   unsupported-method response permits a fresh local sample alone. Wait for start approval before
   making Claude's potentially billable quota probe. For one approved first task,
   enforce the reserve and current limits even if forecast pacing is disabled.
   The forecast alone can defer ordinary donations but cannot block this attempt.
   Codex estimates cost and cannot enforce a dollar cap.
   Require both current windows unless the Codex bucket explicitly reports a
   live weekly window with a null companion. The plan name does not determine eligibility.
   Missing data, rejection and expired windows cannot establish that exception.

### Evidence for the Codex start in [#228](https://github.com/serg1210/swarm/issues/228)

For SWARM-DOD-1.0 A1, record the candidate SHA, browser, CLI version and plan
type. Use a fresh pairing on the reported weekly-only plan. Record UTC times
for page load, preview, approval, GitHub claim, visible board update and passing
Swarm verification. Keep the task and repository fixed. Require exactly one
matching claim, board visibility within 60 seconds of the GitHub event, a signed
receipt and a passing check on the submitted PR revision. Link the claim, PR and
check. A local submission, delivery message or exit code alone leaves this unproven.
Keep failed attempts. Omit pairing secrets and raw account or session output.

An independent reviewer should reproduce the refusal cases in
`test/guided-quota.test.mjs` and the local submissions in `test/first.test.mjs`.
These tests cover a subset of A2. The full A1 benchmark needs two fresh pairings
per runner and a verified PR for each runner.

## Decision signals

Record previews, starts, verified pull requests, first independent reviews and
merges separately. Ask for elapsed time to the preview and which step blocked them.
A decline is useful feedback. Avoid collecting prompts or home paths.

| Decision | Proposed signal | Action |
| --- | --- | --- |
| Invite the next five | At least four can preview without help and three reach a verified PR | Refill small tasks before inviting |
| Pause invitations | Fewer unclaimed small tasks than new volunteers | Ask maintainers to scope more work or review the queue |
| Pause automatic runs | A stale start spends quota or touches another submission | Reproduce it in the local board tests and fix it |
| Add a second repository | The owner supplies three scoped tasks, offline checks and a reviewer | Run one fork contribution before listing broadly |

These are pilot targets. The ledger measures completed work and cannot tell us how
many people abandoned setup. Prioritize a maintainer import from labelled issues
only after a second owner has tried writing three tasks. Keep any import as drafts
until a maintainer supplies the paths and approves the checks.

See [the next pilot and task list](ISSUE-TO-REPEAT.md) for the path from an
outside maintainer's first issue to a second request.
