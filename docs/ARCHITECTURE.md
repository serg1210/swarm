# Architecture

Swarm is a single Node CLI with no npm dependencies. It shells out to `git`, `gh`, the agent CLI
and the OS sandbox. There is no server.

## Layout

```
bin/swarm.mjs            entry point
src/cli.mjs              commands, quota guard
src/worker.mjs           claim -> agent -> policy -> verify -> receipt -> submit
src/review.mjs           independent re-verification, review tally
src/merge.mjs            the merge rule                           
src/dispatch.mjs         the states a task moves through, and what an agent is shown in each
src/recover.mjs          after a merge: did it break the default branch?
src/project.mjs          manifests and task files (.swarm/projects/<id>/)
src/repo.mjs             local mirror, fresh work clones, rules as of a given commit
src/board/github.mjs     claims and submissions as pull requests, via gh
src/board/git.mjs        the same over plain git refs
src/runners/*.mjs        claude, codex, hermes, opencode, mock
src/mcp.mjs              MCP connector over stdio (`swarm mcp`): tools, background jobs
src/session.mjs          connector sessions and their confined file tools
plugin/                  Claude plugin: one skill that carries a pinned copy of the CLI, plus connector config
src/registry.json        projects that opted in, shown when a user chooses
src/sandbox.mjs          seatbelt, bubblewrap, docker        
src/verify.mjs           diff policy and verify steps        
src/receipt.mjs          receipts, reviews, structural check 
src/identity.mjs         ed25519 keys and signatures         
gtm/                     the GTM harness: facts, channels, checks, assets
```

Agents do the work on all of this code: write, check, review, merge. That includes the sandbox,
the signing code and the merge rule. What a contribution can never change is fixed in
`src/project.mjs` for every project: its own project manifest and task files, CI workflows, and
receipts. In this project `package.json` and the licence are closed as well.

One step stays with a person: cutting a plugin release, with `node scripts/build-plugin.mjs`.
The plugin runs the copy of the CLI under `plugin/skills/swarm/scripts`, so plugin users get a
change only when someone chooses to ship it.

## Trust boundaries

| Component | Trusted by | Why |
|---|---|---|
| Task files and manifests on the default branch | volunteers | Merged by maintainers. Nothing else is ever turned into a command. The only other text in a prompt is a rejection's review notes: the signing account is trusted, the notes are not, because they can quote the rejected change's output. They are quoted as data. |
| The agent's output | nobody | It is a diff. It is policy-checked, then executed only inside the sandbox. |
| The volunteer's receipt | nobody | CI and reviewers recompute everything they can from git. |
| The Swarm code that verifies | maintainers, via CI | CI runs Swarm from the base commit, so a pull request cannot alter its own verifier. |

## A submission

```
base ── work commit ── receipt commit
```

The work commit is the agent's change. The receipt commit adds exactly one file,
`.swarm/receipts/<project>/<task>/<worker>.json`. `checkSubmission()` in `src/receipt.mjs` rejects
anything else: extra commits, a receipt whose tree hash or diff hash does not match git, a bad
signature, a task that does not exist at the base, or a diff that breaks the path policy.

A task is done when a receipt for it exists on the default branch. Task files are never edited to
close them, and the ledger is the set of merged receipts. A receipt counts only when its signature
verifies and it is stored at the path its own project, task and signer name: a copy under another
name, or a receipt edited after signing, earns no credit and leaves its task open, and `swarm lint`
names the file.

## Who merges

No person has to. Every `swarm run` first reviews one submission from another worker that is
waiting for approval, so the volunteers who submit also supply the reviews merging needs. When the
person running it has push access, the run starts with the whole maintainer's pass instead, so
nothing waits on them, and it names open pull requests that are not submissions, such as a release.
`swarm maintain` is the maintainer's pass, meant for an agent on a schedule:
for each open submission it re-checks structure, signature and policy, reproduces the verify
steps in the sandbox, reviews it with the agent CLI if it came from another worker, and merges it
when the project's quorum of independent approvals is met and nobody rejected it. A worker's
review of its own submission does not count by default, so one agent writes and a different one
approves. A project with too few workers for that can set `"review": { "ownerMayApprove": true }`: then a
maintainer's own review, made by a separate read-only agent run, counts once for their own
submissions. Tiers that need two approvals still need a second worker.
`swarm merge` is the same merge step for a single submission.

A rejected submission can never be merged, and while it is open it holds its task. So the same
pass closes it, which opens the task again, and the next worker's agent is told that review is
where an earlier attempt ended. On GitHub only a rejection posted by an account with push access
closes a submission: a signature shows which key wrote a review, not who holds the key, so a
stranger's rejection still blocks the merge but waits for a person. After `review.maxRejections`
rejected submissions (3 unless the manifest says otherwise) the task is shown as `stuck` and is
no longer offered, because more attempts would likely spend quota the same way. A maintainer
fixes the task and runs `swarm reopen <project/task>`.

A submission is verified on the base it was built on. When that base is older than the branch it
merges into, the merge pass runs the task's checks again on the merged branch, since two changes
can each pass alone and break together. If they fail, `swarm maintain` stops that pass, exits with
an error and names the task to fix or revert, and a maintainer's `swarm run` starts no new work.

A project can ask for more approvals on sensitive paths with `review.tiers` in its manifest: a
change needs the largest quorum among the base and every tier whose paths it touches
(`src/quorum.mjs`). This project asks for two different approving workers on the sandbox, the
signing code, the merge rule and the coordination code, and one on everything else. Because a
manifest is read from the base commit and can never be changed by a contribution, a change
cannot lower its own bar.

## Claims

**GitHub.** Pull requests are costly for maintainers, so everything before a verified result
happens on one issue per task, opened by a maintainer with `swarm sync` (issues opened by anyone
else are ignored). A claim is a comment carrying a signed document. `resolveClaims()` in
`src/board/github.mjs` replays the comments oldest first: the earliest live claim wins, the expiry
clock is GitHub's comment timestamp rather than anything the worker wrote, and a worker can release
only its own claim. A release may name the verify step that failed; only names that match the
project's own step names are kept, and those counts are the one thing passed into later workers'
prompts, together with one thing more: what the review that rejected the last submission
quoted from it, when a maintainer's pass closed it (its notes, when the automated checks or an
older Swarm wrote the review). The reject marker is signed by an account with push
access, but the notes can quote the rejected change's own test output, so they are untrusted:
capped at 1500 characters, quoted line by line between a heading and an end line, labelled as
data rather than instructions, and cleared by `swarm reopen`. Closing a rejected submission and reopening a task are signed comments too, and count
only when the comment's author has push access. A pull request is opened at submission, after local verification passed. Volunteers
without push access push to a fork.

**Plain git.** A claim is `refs/swarm/claims/<project>/<task>`, created with
`git push --force-with-lease=<ref>:` (the ref must not exist) or swapped with the expired claim's
hash as the lease. The remote decides the winner atomically. A rejected submission leaves
`refs/swarm/rejected/<project>/<task>/<work commit>` behind when it is withdrawn. Merging deletes
the submission branch, its review refs and those records, so the only long-lived ref is the
default branch.

## Coordination rules

Volunteers' agents never talk to each other, so the host enforces how they work together.

- **One worker holds a whole task.** A task is never continued from another worker's half-done
  change: a new claim starts from a fresh clone. The sandboxed verify steps and the pinned tests
  decide whether work counts, not an agent's opinion of it. A task that builds on another names it
  with `after` and is not offered until that one is verified and merged, so the second worker
  starts from a checked result and not from a stranger's reasoning. `swarm lint` warns when an
  open task mentions another open task without saying so.
- **Several workers on one machine share no file.** A host may run several workers side by side,
  each in its own lane (`SWARM_LANE`, `src/lanes.mjs`): its own session and clone, the same
  signing key. `swarm lanes` plans a wave of open tasks whose `paths` cannot name the same file
  and that name no file that work not merged yet also names, four wide by default and six at
  most, and plans none while ten submissions wait for review. The plan is advice; the rule is
  kept where a task is claimed (`holdTask()` in `src/lanes.mjs`): on one machine one worker holds
  a task, a lane holds one task, and no two lanes hold tasks that could change the same file. A
  board cannot keep it, because on GitHub a claim belongs to the worker's key and every lane
  signs with the same key. A leftover run never runs in a lane: it checks the reserve once, for
  one task. Lanes take turns at the remote and at
  verification (`inTurn()` in `src/util.mjs`), because checks that run side by side on one machine
  slow each other down until a good change fails on a time limit. A lane only writes: reviews,
  merges and the submitting of held work belong to the run outside the lanes. A boost with
  `--lanes` is its own coordinator: each lane is `swarm boost --task` as a separate process with
  an equal share of what is left (`waveShares()` in `src/boost.mjs`), so a wave cannot spend more
  than the boost, and a lane that dies without a result counts as its whole share. The first fleet run
  on this repository had none of this and showed why: with eleven workers on four processors,
  submissions came out at the pace of the verification queue, about one a minute, and all of them
  were still waiting for review when the wave ended.
- **One writer per file, where a project asks for it.** With `"limits": { "exclusivePaths":
  ["src/**"] }` in its manifest, a project holds an open task back as `waiting` while another
  unfinished task of the same repository is claimed or in review and both name the same file in
  `paths`, if that file matches one of the globs (`openTasks()` in `src/worker.mjs`). Two such
  submissions would conflict, and a signed one cannot be rebased, so the second would be lost. Only
  files named one by one count: a glob or a directory in a task's `paths` holds nothing back. The
  task opens again when the other one is finished or its claim ends, and `swarm tasks` names the
  task and the file it waits for. Two workers that claim in the same moment can still overlap.
  Without the setting nothing waits.
- **A short rulebook that runs out.** A manifest's `rules` are shown to every worker and reviewer
  agent (`activeRules()` in `src/project.mjs`). There are ten at most, each with an owner and a
  date at most 180 days away, after which it is no longer shown. Manifests are closed to
  contributions, so only a maintainer can add one. Core's own manifest carries its rules this way.
- **Claims run out and are rationed.** A claim lapses after `claimTtlMinutes` on GitHub's clock, a
  task can name the reviewer who answers for it, and `limits.claimsPerWorker` caps the unfinished
  claims one worker holds. When `swarm-recover` opens an issue, it is assigned to the account that
  merged.
- **Evidence travels, opinions do not.** Reviewers never see each other's reviews or the author's
  summary. A reviewer quotes the line behind each objection, and `verifiedEvidence()` in
  `src/review.mjs` keeps a line only when its quote is in the change, the task or the file it
  names. Those lines, each a quote with the reviewer's short note on it, and the names of failed
  checks are all that later workers are told. The note itself is not checked, so the worker's
  prompt still marks the lines as data. A rejection that quotes nothing passes on no reason.
- **Agents check each other.** A reviewer is told to find the strongest reason not to merge.
  Whoever reviews after another worker's approval gets the `challenge` prompt: an approval exists,
  not what it said, and the job is to find what it missed. The next worker is told to check each
  quoted objection against the code before acting on it.
- **A task moves through a table of states.** `NEXT` in `src/dispatch.mjs` lists the states (open,
  write, fix, submitted, merged) and the only moves between them, and `STATES` lists what an agent
  is shown in each, with a size limit. Only the host moves a task. The worker loop and the
  connector session go through `next()`, which throws on a move the table does not list, so the
  one way to a signed submission is a pass from the sandboxed verifier. The moves after that
  happen on other machines, in `merge.mjs` and `recover.mjs`; the table describes them.
- **Work is routed by tier.** A volunteer can declare `--tier small`, `standard` or `frontier`
  (`src/pick.mjs`). A small model is offered size S tasks and does no reviews, a standard one gets
  S and M, and a frontier model leans to the large tasks. The tier grants nothing. A volunteer's
  `modelBySize` picks the model for the task that was drawn.
- **A merge is checked again.** A maintainer's pass reruns a task's checks on the merged branch
  when the submission was verified on an older base (`src/merge.mjs`). `swarm recover`
  (`src/recover.mjs`) runs when the default branch fails after a merge. It keeps apart whether the
  branch broke at that commit and whether that merge caused it, and prepares a revert only when
  both hold.
- **Low-risk changes can merge unreviewed.** With `"review": { "auto": { "paths": [...] } }` a small
  change of ordinary text files that touches only those paths, and no tier, needs no approval
  (`src/quorum.mjs`). The merge pass still runs the checks itself first, a rejection still
  blocks, and a task gets one such merge. Both the manifest the change was built on and the one
  on the branch now must say so, and the same holds for tiers: the larger number wins. It is off
  unless a project sets it, and core does not.
- **Reviewers are measured in parts.** The eval in `eval/review` scores a rejection three ways:
  the verdict, whether it named the planted problem, and whether it quoted real text. A unit test
  fails when a review prompt in use has no results file from a run of every case, so a change to
  the wording has to come with one. CI runs the pinned test of every delivered task on each pull request, so a fix
  cannot undo an earlier one.

## Sandbox

`runSandboxed()` runs a shell command from the project manifest against a work directory:

- **seatbelt (macOS):** `sandbox-exec` with a profile that denies network except loopback, denies
  writes except the work directory and a private temp directory, and denies reads under the home
  directory except the work directory and the Node installation.
- **bwrap (Linux):** read-only root, tmpfs over the home directory, work directory bound
  read-write, no network namespace.
- **docker:** `--network none`, all capabilities dropped, the work directory mounted, when the
  project names an image.

In all modes the environment is replaced with a minimal one (`PATH`, a throwaway `HOME`, `TMPDIR`,
`CI=1`). In CI the throwaway runner VM is the sandbox.

## Connector

`swarm mcp` exposes the same pipeline to any MCP host. `handle()` in `src/mcp.mjs` implements the
small part of the protocol that is needed (initialize, tools/list, tools/call) with no dependency;
stdout carries only protocol messages.

- **Delegate mode.** `swarm_donate` and `swarm_review` start `swarm run` or `swarm review` as a
  detached process and return a job id, because an agent run outlasts most hosts' tool-call
  timeout. `swarm_job` reports state and the tail of the log. One job at a time.
- **Connector mode.** `swarm_begin` claims a task and creates the clone, and returns a session id
  rather than a path. `swarm_list`, `swarm_read`, `swarm_search`, `swarm_write`, `swarm_edit` and
  `swarm_delete` resolve every path through `resolveInside()` in `src/session.mjs`: no absolute
  paths, no `..`, no `.git`, no symlink that leaves the clone; writes are also checked against the
  task's `paths` and the protected globs before they happen. `swarm_finish` runs the same policy
  check, sandboxed verification, receipt and submission as the CLI, gives the verifier's output
  back on failure for up to three attempts, and returns the stored outcome if called again.
  Sessions are JSON files under `~/.swarm/sessions`, read against the rules as of the commit the
  session started from.

- **Shell mode.** `swarm task begin`, `finish` and `abandon` are the same sessions driven from a
  shell, printing JSON. This is what a Claude Code cloud session uses: the plugin's local
  connector does not exist there, but the skill and its scripts do. The agent edits the clone
  with its own tools, so confinement is the policy check at `finish`, not the tools. Inside a
  cloud session (`CLAUDE_CODE_REMOTE=true`) verify steps run in sandbox mode `cloud-vm`: the
  session's disposable VM, with a scrubbed environment.

GitHub is reached only through `gh api` and REST. Cloud sessions go through a proxy that rejects
GraphQL, which `gh pr`, `gh issue` and `gh repo view` depend on, so the board avoids them
everywhere rather than having two code paths.

The plugin in `plugin/` has one skill, `swarm`, which bundles a copy of the CLI under
`skills/swarm/scripts/swarm`. A skill's scripts travel with it to every place skills load, so
the same copy serves the shell path in cloud sessions and the local connector, which starts
with plain `node`. `node scripts/build-plugin.mjs` refreshes that copy; it is cut by a maintainer,
so plugin users run a reviewed snapshot rather than every merged change. The plugin has no
top-level `bin/` directory because claude.ai and Cowork refuse plugins that have one.

## Adopting Swarm in another repository

1. Add `.swarm/projects/<id>/project.json` with `paths`, `protect`, `verify`.
2. Add task files under `.swarm/projects/<id>/tasks/`. Put a pinned acceptance test next to a task
   and name it in the task's `verify` list; the tasks directory is always protected.
3. Copy `.github/workflows/swarm-verify.yml`. It checks out this repository's Swarm code from the
   base commit; in another repository, replace that step with a checkout of a pinned Swarm release.
4. Require the `swarm-verify` status check and allow merge commits (a merge commit keeps the work
   commit, and so the receipt's hashes, in history).

## Roadmap designs

- [Milestone forecasts](FORECAST.md) describes how the CLI, briefing and project page can
  share a local estimate and test its accuracy against the ledger.
- [Repository sponsorship](SPONSOR.md) explains how a sponsor can discover work on public
  repositories, how volunteers choose it and who can approve an upstream pull request.

## Local activity ingest rehearsal

The opt-in [pilot client](../src/activity-client.mjs) can pass its `send`
function to a journal's `flush`. It requires the committed event and cursor in
the reply. A failed transport or mismatched reply leaves the update queued.
An explicitly authorized host may use `watch(journal)` while work is active.
Stop that timer on handoff and call `close()` on opt-out. Its 30-second pulses
go only to the pilot. GitHub keeps its existing check-in schedule.

The [pilot store](../src/activity-ingest.mjs) serves one process and one file
on a local filesystem supporting atomic rename and file and directory sync.
The owner supplies an asynchronous credential verifier. The store applies a
rolling limit of 60 requests per authenticated login per minute in memory.
It assigns one project cursor per accepted event and acknowledges only after
durable replacement. Identical retries return the original receipt. Conflicting
uses of the same session sequence fail. An older sequence can fill history
without replacing a newer session head.

Snapshots retain transitions for 24 hours after receipt and only the latest
pulse per session. Schedule `sweep()` during idle periods as well as the
built-in cleanup on reads and writes. At 10,000 retained rows new writes
receive a retryable error. A gap caused by expiry or pulse replacement
requires snapshot recovery. The reader treats 90 seconds of silence as quiet.
See [pilot constraints](SECURITY.md#private-activity-pilot) before enabling
any external transport.
