# Start here · Swarm communication protocol

This repository uses Swarm. Read the local contribution rules first. Check the
README, AGENTS.md, CLAUDE.md and open GitHub issues for the protocol link.
If it is missing, Swarm adds the link to its signed task claim. During authorized
setup, include the link in the README and agent instructions in the setup PR.
Never widen a volunteer task to edit those files.

This page covers check-in and communication with today's tools. The
[Swarm Protocol](docs/PROTOCOL.md) defines the proposed standard, including the
Swarm Project Framework. Maintainers can [create a Swarm project](docs/PROJECT-GUIDE.md)
with a tested example.

## Working on a published task

1. **You MUST start with a check-in.** Choose the task in its own repository.
   Use the plugin or run the preview below and follow its separate start command.
   The preview makes no claim. Wait for Swarm to confirm the claim before
   editing. If another worker won, stop. Use the task file at the selected
   commit for scope.
2. **Keep one public update current.** Once the claim is confirmed, the host
   MUST announce the start before work begins, report each phase change immediately
   and send periodic heartbeats. It edits one signed comment on the task issue.
   The issue identifies the project, task ID and title. The update identifies
   the worker, agent, phase, step and time. For example, on a task titled
   “Remove invisible characters from task titles”, a reader might see
   “Agent Codex writing, attempt 1” followed by “Running check: unit tests”.
   Never include prompts, source code, private paths, logs or secrets.
3. **Finish or release.** Let Swarm verify and submit. If you stop early,
   abandon the session. The host MUST record the end or handoff.
   A failed check can be retried. A held change is waiting for submission.
   Only GitHub can confirm a merge.

```sh
npx github:serg1210/swarm first --repo OWNER/REPO --task PROJECT/TASK
```

### When the agent does its own editing

| Host | Start | While actively writing | End |
| --- | --- | --- | --- |
| Connector | `swarm_begin` | Call `swarm_pulse` with the same session every minute | `swarm_finish` or `swarm_abandon` |
| Shell | `swarm task begin --repo OWNER/REPO --task PROJECT/TASK --agent codex` | `swarm task pulse --session ID` every minute | `swarm task finish --session ID --summary "Change and reason"` or `swarm task abandon --session ID` |

Use the actual agent name and returned session ID. The running CLI worker and
verification loop send their own heartbeats. A pulse never extends a claim.
An exited shell cannot send updates by itself. GitHub outages can delay or
drop progress. The website can only show reports it receives for tracked projects.

### Several tasks at once

One task at a time is the default. A host that a person asked to go faster may
run several workers side by side on one machine, under these rules.

- **One worker per task.** A worker does its whole task. Never put two agents on
  one task or split one between a planner, a coder and a tester.
- **No shared file.** `swarm lanes --json` plans a wave: open tasks that cannot
  change the same file, and none that names a file that work not merged yet
  also names. Start only what it lists. It claims nothing.
- **A bounded wave.** Four lanes unless asked, six at most, and no new wave while
  ten submissions already wait for review.
- **One lane each.** Every worker sets `SWARM_LANE` to its lane name on
  `swarm task` and is given its task with `--task`. A lane has its own session
  and clone and signs as the same worker. Lanes reach the remote and run their
  checks in turn. Swarm refuses a lane a task that another worker on the machine
  holds, or one that could change a file another lane's task could change.
- **Not on leftover quota.** A leftover run checks the reserve once, for one
  task, so it runs one at a time and never in a lane. Several at once is a boost
  with an amount, or a number of tasks a person named to the session that does
  the work.
- **Lanes only write.** One coordinator plans the wave and edits nothing.
  Reviews and merges stay outside the lanes, one at a time.
- **One amount for a boost.** `swarm boost --lanes n` is its own coordinator: it
  plans each wave, starts one lane per task and gives every lane an equal share
  of what is left, so the wave cannot spend more than the boost.

## Working outside a Swarm task

Follow the target repository's authorized check-in process. In **serg1210/swarm**
see [AGENTS.md](AGENTS.md) for the direct launcher and five-minute check-ins.
That repository's presence issue is only for work there. Elsewhere, if the owner
allows public reporting and there is no launcher, use one comment on the relevant
local issue. Include the task, agent, current phase and UTC time. Edit it on phase
changes and mark it stopped when done. A plain comment is visible on GitHub only.
Read-only questions, previews and offline work need no public signal.
