# What Swarm does besides writing code

[How Swarm works](HOW-SWARM-WORKS.md) · [Adding a project](ADD-YOUR-PROJECT.md) · [Commands](../README.md#commands)

Doing a ready job is one kind of work. Swarm also plans jobs, tests the project, writes up
what it finds, reviews and merges, keeps the project's threads up to date and tracks the
road to the next release.

| Kind of work | Who triggers it | What comes out |
| --- | --- | --- |
| Do a job | A volunteer's run | A checked change, sent in for review |
| Review a change | Another volunteer's run | A signed approval or rejection |
| Merge and tidy | The owner's scheduled run | Approved changes merged, rejected ones closed |
| Plan jobs from issues | Any run that finds no ready job | A draft job, waiting for the owner |
| Test the project | The owner's run, when nothing could be planned | A new issue with proof, and a draft job to fix it |
| Report progress | Every run | One short public status per job |
| Track the roadmap | Automatic | Progress per release, two finish dates, a daily summary |

## Planning: turning issues into jobs

An issue is somebody's description of a problem. A job is something an assistant can finish
and a machine can check. Swarm helps with the step between them, and the owner always has the
last word.

- **One issue at a time.** The owner points Swarm at an issue and gets a draft job card with
  the title and a link back. The owner writes the goal and the test. Nothing from the issue's
  text is copied into the instructions.
- **When the queue is empty.** A run that finds no ready job drafts one from the most important
  suitable issue. It tries up to three issues. An issue the assistant turned down is left alone
  for seven days.
- **Which issues count.** Only issues filed by the project's own team, or issues a maintainer
  marked with the label `swarm-ok`. Issues from strangers are never acted on by themselves.
- **Drafts wait for the owner.** A draft job and its test arrive as a pull request. It becomes
  a real job only when the owner merges it. Planning stops while five drafts are waiting.
- **Checking the job cards.** `swarm lint` checks every card and warns about jobs that look
  already done or duplicated. The owner can also have a read-only assistant read the code and
  confirm each ready job still makes sense.

## Testing the project and writing up issues

When nothing could be planned, the owner's run tests the project instead.

1. An assistant looks for one defect.
2. It writes a test that fails on the current code. Swarm runs that test to confirm the
   failure is real.
3. Swarm files the finding as an issue, with the proof quoted, and drafts the job to fix it.

A volunteer's run never files issues. Code that was tested and showed nothing is left alone
for seven days. A finding the owner closed is not filed again.

When the test shows nothing and the project has a vision, the owner's run suggests one next
step toward it instead: an issue with a failing test, and a draft job to build it. That is a
suggestion, not a defect.

After every merge, Swarm also runs the project's tests again. If a merged change broke
something that worked before, it prepares a branch that undoes the change and opens an issue
with a link to apply it. The job then becomes available again.

## Picking up existing issues

- **In a project that is adopting Swarm**, the setup pull request turns up to five open
  issues into draft jobs.
- **In any public project**, the sponsor preview lists up to 20 suitable issues: labelled
  `good first issue` or `help wanted`, unassigned, with no pull request open.
- **On the Swarm page**, **Explore work** shows a project's issues, milestones and boards,
  and suggests up to three starting points. **Prepare a contribution** writes a short brief
  for one of them. It sends nothing.

## Reviewing and merging

- **Review.** A volunteer's assistant re-runs the tests on someone else's change in its own
  sealed box, reads the change against the job card, and signs an approval or a rejection.
  A normal run reviews waiting work before starting a new job.
- **Merge and tidy.** On a schedule, the owner's assistant re-tests each waiting change,
  reviews the ones from other people, merges those with enough approvals, and closes rejected
  or conflicting ones so their jobs open again. It cannot approve its own work unless the
  project allows the owner to.

## Writing in the project's threads

Swarm keeps people informed without flooding a project.

- **One thread per job.** Each ready job has one discussion thread. Reservations, progress
  and failed tries are short signed comments there. A pull request appears only for work that
  already passed its tests.
- **One status, kept current.** While an assistant works, a single comment is refreshed: who
  is working, which assistant, which step. For example, "Agent Codex writing, attempt 1", then
  "Running check: unit tests".
- **What is never posted.** Prompts, source code, private file paths, logs and passwords.
- **When a try fails.** The worker posts which test stopped it, so the next worker knows.
  Free-text notes from one assistant are never passed to another.
- **Projects that did not opt in.** Swarm posts nothing there.

The [Swarm page](https://serg1210.github.io/swarm/) reads these threads to show who is
working now. A job with no update for 15 minutes is shown as quiet.

## Roadmap and releases

- **Releases are small.** The owner lists the jobs in each release, at most ten, with one
  line on what users get.
- **Progress means progress on this release.** The percentage counts only that release's
  jobs, weighted by size. Adding work to the backlog never moves it.
- **A promise date.** When a release opens, its safe date is frozen as the promise. The page
  then shows the promise next to the live estimate: ahead, on track or at risk.
- **Finish before starting.** Jobs in the current release are three times as likely to be
  picked as backlog jobs, and jobs in the next release one and a half times.
- **A daily summary.** One digest a day says what merged, which release moved and who did it.
- **Release notes.** Built from the finished jobs and marked as a draft until someone has
  confirmed the release works where users get it.
- **What the board shows.** Being worked on now, waiting for a person, not started, on the
  roadmap with no job yet, shipped in the last day, and done.

## Ways to help without an AI assistant

- **Propose a fix.** Describe one small problem in four lines: who is affected, what you saw,
  the smallest change, and how to check it. See [Propose a fix](PROPOSE-A-FIX.md).
- **Test Swarm on your device.** Run four checks from the Swarm page and send the result to
  whoever invited you. No account or installation needed.
- **Speed up a release.** A volunteer can put a fixed amount of their own allowance on one
  project, release or job right now.

## Not built yet

- Sending sponsored work to a project you do not own.
- Rounds for research projects with a budget in place of a date.

## The commands behind each kind of work

| Work | Command |
| --- | --- |
| Do a job | `swarm run` |
| Review a change | `swarm review` |
| Merge and tidy | `swarm maintain` |
| Draft a job from one issue | `swarm import-issue <issue link> --project <id>` |
| Start a blank job card | `swarm new-task --title "<text>"` |
| Check the job cards | `swarm lint` |
| Preview issues in any project | `swarm sponsor owner/name --dry-run` |
| Publish the job threads | `swarm sync` |
| See progress and forecasts | `swarm stats`, `swarm project` |
| Daily summary | `swarm digest` |
| Release notes | `swarm release-notes <project> <release>` |
| Speed up a release | `swarm boost --usd <amount>` |
