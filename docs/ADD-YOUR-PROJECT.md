# Adding a project to Swarm

[How Swarm works](HOW-SWARM-WORKS.md) · [What else Swarm does](WHAT-SWARM-DOES.md) · [Full setup reference](ADOPTING.md)

Any public project on GitHub can be added. There are three levels, and each one asks for more
from the project's owner. Start at the level that matches what you are allowed to decide.

| Level | Who can do it | What happens | What reaches the project |
| --- | --- | --- | --- |
| **1. Suggest it** | Anyone | The project is put forward for the Swarm page, where people can browse its open work. | Nothing. |
| **2. Sponsor it** | Anyone | Swarm picks suitable open issues and you can try one on your own computer. | Nothing. The result stays on your machine. |
| **3. Adopt it** | The project's owner | Volunteers' assistants do the jobs the owner publishes, and send them in for review. | Pull requests, one per finished job. |

## Level 1: suggest a project

1. Open the [Swarm page](https://serg1210.github.io/swarm/).
2. Under **Add a project**, type the project's GitHub name, for example `excalidraw/excalidraw`.
   You can add a goal that says what needs help.
3. Select **Check project**. If nobody has suggested it yet, select **Review draft on GitHub**
   and then **Create**.

That creates a public request and a pending row on the page. Swarm's maintainers review it
before it becomes a full listing. Closing the tab before **Create** leaves nothing behind.

A listed project has an **Explore work** button that shows its issues, pull requests,
milestones and boards straight from GitHub. Swarm shows no invented activity for it and
starts no automated work. A project is listed only when its own published rules allow
AI-assisted contributions.

## Level 2: sponsor a project

Sponsoring lets you see what Swarm could do for a project before its owner installs anything.

1. **Preview.** `swarm sponsor owner/name --dry-run` reads the project's open issues and shows
   the ones that fit: labelled `good first issue` or `help wanted`, not assigned to anyone, and
   with no pull request already open. It takes up to 20. It also shows which tests it would run.
2. **Save a snapshot.** The same command without `--dry-run` saves that list on your computer,
   signed with your key. This spends no AI allowance and touches nothing on GitHub.
3. **Try one issue.** You approve one issue, describe it in your own words and list the files
   involved. Your assistant makes the change, the tests run in a sealed box, and you get a
   signed patch file on your own machine. See [local work on a sponsored issue](SPONSOR-WORK.md).

Swarm stays out of a project that says no. A file named `.swarm-optout`, the topic `no-swarm`,
or a rule against AI-written contributions each stop it.

Sending sponsored work to a project you do not own is not built yet. The design requires the
owner's clear permission first, and at most two open Swarm pull requests per project.

## Level 3: adopt Swarm in your own project

This is the full setup, and only the project's owner or an administrator can do it.

1. **Preview.** `swarm adopt owner/name` shows the tests Swarm found and which open issues
   could become jobs. It reads public data only and changes nothing.
2. **Let Swarm prepare the setup.** `swarm adopt owner/name --open-pr` opens one draft pull
   request in your project. It holds the project settings, up to five draft jobs made from
   your issues, and a checklist of what is left to do.
3. **Write the jobs.** For each draft, write the goal, the files that may change, and the test
   that proves it. A draft is never offered to volunteers. A job is offered only after you mark
   it ready and merge it.
4. **Turn on the checks.** Add Swarm's check to your project so every incoming change is
   re-tested with your rules, and require that check before anything can be merged.
5. **Publish the board.** `swarm sync` opens one discussion thread per ready job. Volunteers
   can now pick them up.
6. **Ask for a public listing, if you want one.** Have at least three small unfinished jobs,
   reviewers who agreed to review, and one real fix sent in by someone without write access.

## Where the work lands

No job goes straight onto your main branch. Each job gets its own short-lived branch, named
`swarm/<project>/<job>/<worker>`, and arrives as a pull request into your main branch.

| Who did the job | Where the branch lives | How it reaches main |
| --- | --- | --- |
| A volunteer without write access | In the volunteer's own copy of the project (a fork). Swarm creates the fork the first time. | A pull request from the fork. Checks and a review must pass, then it is merged. |
| Someone with write access | In the project itself. The branch is removed after merging. | A pull request. Checks and a review must pass, then it is merged. |
| The owner | In the project itself. | A pull request. The owner may approve their own change if the project allows it. |

There is no separate long-lived Swarm branch that mirrors main. The pull request is the
holding area: work waits there until it is checked and approved.

An owner who wants small, low-risk changes to go straight in can name paths where that is
allowed, for example documentation changes of at most 40 lines. The tests still run first.
Everything else waits for a reviewer.

## What the owner controls

| Setting | Default | Meaning |
| --- | --- | --- |
| Files that may change | Everything | Narrow this per project and per job. |
| Protected files | Job cards, settings, checks, records | No contribution can change these, whatever else is allowed. |
| Tests to run | None until you name them | Run on every change, in a sealed box with no internet. |
| Size limit | 40 files, 2,000 lines | A bigger change is refused. |
| Reviewers needed | 1 | Ask for more on sensitive parts. |
| Rejections before a job is paused | 3 | The owner reopens it. |
| Reservation time | 90 minutes | After that the job is free again. |
| Jobs per release | At most 10 | Keeps each release small enough to ship in about a week. |

The owner also decides what counts as a job, who reviews, and whether to merge. Being listed
on Swarm gives nobody else any rights over the project.
