# A first contribution

## Help from a phone or laptop

Open [Test on my device](https://serg1210.github.io/swarm/#help). Three examples exercise
task links, claims and releases using sample data. The fourth checks the join buttons
on your screen. The board reads public GitHub information. Check results stay on your
device until you choose to share. A passing check adds no points or submissions.

If a check fails twice, look for an existing report before opening the suggested
GitHub draft. Only you can submit it. Without an account, send the result to the
person who invited you. For another volunteer use **Invite a friend** or **Copy invite**.
The invitation always goes to the general board check, even when a task is taken.

**Copy request for my AI** gives Claude Code or Codex a request to preview one named
task. The preview command checks the live queue. Pasting a request uses your assistant
and may download Swarm. The request asks your assistant to wait for approval. Read
the plan before allowing any work. The start step can spend quota and post publicly.

## When the queue is empty

Choose **Copy review request** to inspect a proposed change. When the board knows
about a pull request, it links directly to the change. Ask how it affects users
and what might break. The review draft stays in your conversation.

Or choose **Copy request to find a fix**. Your AI checks existing tasks, issues and
pull requests for duplicates, then proposes a small bug fix, missing test or
refactor. Check the evidence and how to verify the result. You decide whether to
send the idea to a maintainer. Either choice uses your AI when you paste it there.

## Launch decision

Give a new volunteer one small, verifiable change to consider and a separate action to
start it. Keep the normal donation loop for people who want to help on several fronts.

At commit `6e13346`, the two listed projects shared a single repository. Core had 20
of 21 tasks done and GTM had 8 of 8. All 28 receipts verified, across three signing keys.
Keys do not establish how many independent people contributed. The last open task,
[practice checks](https://github.com/serg1210/swarm/issues/71), had already had two
submissions closed. A new volunteer could install successfully and find nothing small
to try. The [original pilot](PILOT.md) needs enough ready tasks for each participant.

## What to borrow

- [GitHub's first contribution guide](https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-open-source)
  starts with work a maintainer has identified for outside help. Recommend an open
  task from the volunteer's selected projects, with small tasks first.
- [GitHub's agent guidance](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results)
  calls for clear scope, files and acceptance criteria. Show the editable paths and
  checks in the preview. Pin a test outside the worker's write scope for each new task.
- [OpenHands](https://docs.openhands.dev/openhands/usage/run-openhands/github-action)
  separates choosing a specific issue from reviewing the resulting pull request.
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

## First pilot

Start with five volunteers and five independent small tasks. Ask each person to run
the preview, explain the proposed action, and decide whether to start. Use the
[existing pilot report](https://github.com/serg1210/swarm/issues/new?template=pilot-report.yml)
and GitHub timestamps. Record previews, starts, verified pull requests, first independent
reviews and merges separately. Ask for elapsed time to the preview and which step
blocked them. A decline is useful feedback. Avoid collecting prompts or home paths.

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

## Quota at start

The Codex parser exists in the base revision, but its runner still returns unknown.
Connect it before recommending a first run. Read only a bounded tail of the newest
local session log. Ignore stale samples and expired windows. The guided start needs
both current windows and respects pacing and the configured reserve. An ordinary
run retains its existing policy for unknown quota. Claude may use a small request to
probe quota at start. Codex has no enforceable dollar cap here. Neither runner can
guarantee that one task will fit entirely inside the remaining allowance.
