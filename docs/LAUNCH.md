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
