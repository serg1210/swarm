# Swarm

**Start here.** This repository uses the [Swarm protocol](SWARM.md). Read it before coding.

Swarm puts your spare Claude Code, Codex or OpenCode quota to work on
open-source tasks that maintainers wrote and checks verify. To see one task before spending any quota, run

```sh
npx github:serg1210/swarm first
```

It needs Node 20+, Git and a signed-in GitHub CLI. Swarm reads the board and shows one
small task when available, its editable paths and the checks it must pass. The preview
updates a local cache. It never starts an agent, writes to GitHub or signs you up for a
recurring run.

To try it, run the separate command it prints. Add `--runner codex` or `--runner opencode`
to choose another agent.
That command checks quota, makes **one attempt** at the exact revision and stops if
the task is taken or the base changes. It may fork, post a claim and progress, and open
a public pull request under your name. It leaves other submissions and your schedule alone.
See [how the first contribution works](docs/FIRST-CONTRIBUTION.md).

## Three steps

1. **Install the plugin.** In Claude Code: `/plugin install swarm --marketplace serg1210/swarm`.
   In the Claude desktop app or claude.ai: Customize > Plugins > Add marketplace > `serg1210/swarm`.
2. **Choose a project.** Say "set up Swarm". Claude lists the projects that opted in and you pick.
3. **Leftover quota does the work.** Claude offers to schedule it: on your computer, where Swarm
   reads your quota windows and keeps a 20% reserve, or in the cloud, where it runs with your
   laptop closed shortly before your weekly window resets. Each run does one task and opens a
   pull request under your GitHub account. You see each run as a short checklist that ticks
   itself off: quota left, project, task, checks, pull request.

Your tokens are spent by your own Claude, on a project you chose. Nothing is pooled or relayed.
What Swarm adds around the agent is the part that makes the result worth a maintainer's time: it
claims a task a maintainer wrote, checks the change against the project's rules, runs the
project's checks, signs a receipt and only then opens the pull request.

```
$ swarm run --task core/glob-braces
› Syncing serg1210/swarm
› Checking your quota
  5-hour: 28% used, resets in 4h 5m; weekly: 40% used, resets in 3d 23h
› Claiming core/glob-braces: Support {a,b} alternation in path globs
› Agent claude working (attempt 1/2, budget $2.00)
› Verifying in seatbelt sandbox
›   unit-tests: node --test test/*.test.mjs
›   task-1: node --test .swarm/projects/core/tasks/glob-braces.test.mjs
✓ Verified: unit-tests, task-1 (2 files, 31 lines)
✓ Submitted core/glob-braces → https://github.com/serg1210/swarm/pull/12  ($0.07 API-equivalent, 23s)
```

That is the first real run against this repository. You can read everything it left behind:
the [claim log](https://github.com/serg1210/swarm/issues/3), the
[pull request](https://github.com/serg1210/swarm/pull/12) with its CI re-verification and signed
review, and the [receipt](.swarm/receipts/core/glob-braces/40553ad5eb16a363.json). In that run the
reviewer was a second key on the maintainer's own account, which exercises the mechanics but is
not an independent review.

Since then:

- [A contribution from someone else's machine](https://github.com/serg1210/swarm/pull/14), sent
  from a fork, reviewed by the maintainer's agent and merged.
- [A change written in a Claude Code cloud session](https://github.com/serg1210/swarm/pull/17) on
  a schedule, then re-tested, reviewed and merged by a second agent with no person involved.
- [A change written by Hermes](https://github.com/serg1210/swarm/pull/15) through the
  connector, merged.

## Build with Swarm

- [How Swarm works](docs/HOW-SWARM-WORKS.md) explains the framework and its standard
  methods in plain language, with measured job sizes, test ratio and cost.
- [Adding a project](docs/ADD-YOUR-PROJECT.md) covers the three ways in: suggest it, sponsor
  it, or adopt Swarm as its owner, and where the work lands.
- [What Swarm does besides writing code](docs/WHAT-SWARM-DOES.md) covers planning jobs from
  issues, testing, reviewing, project threads and the release roadmap.
- [Swarm Protocol](docs/PROTOCOL.md) defines the Swarm Project Framework and the
  proposed rules for independent workers to claim, verify and deliver work.
- [How to create a Swarm project](docs/PROJECT-GUIDE.md) walks maintainers through
  a runnable first task, a volunteer pilot and a verified release.
- [Adopting Swarm in your repository](docs/ADOPTING.md) documents the current
  configuration, checks and GitHub setup.

> **Status.** Tested end to end: the Claude Code and Codex runners, Hermes through the
> connector, the macOS, Linux (bubblewrap) and Docker sandboxes, installing from the plugin
> marketplace, a Claude Code cloud scheduled task, and the GitHub flow both with push access and from a fork.
> Not yet tested: Codex as a connector host. Cowork was tried once and could not submit; Swarm now
> checks that before it starts a task. See [Known limits](#known-limits).

## Without the plugin

The same pipeline as a plain command-line tool.

Needs Node 20+, `git`, the [`gh`](https://cli.github.com) CLI (logged in), and Claude Code or Codex
0.131.0 or later logged in with your own plan, or OpenCode with your own provider. No npm dependencies are installed.

```bash
npx github:serg1210/swarm init
```

```bash
npx github:serg1210/swarm doctor
```

```bash
npx github:serg1210/swarm tasks
```

```bash
npx github:serg1210/swarm run --dry-run
```

`--dry-run` does everything locally and pushes nothing, so you can read the result first. Drop it
to submit. `swarm review` verifies someone else's submission instead of writing one.

## Where it runs

| Where | How | Tested |
|---|---|---|
| Claude Code on your computer | The plugin's connector starts the official CLI boxed in (no shell, no network), reads your quota windows first | Yes |
| Claude Code cloud sessions and cloud scheduled tasks | The skill runs the CLI it carries inside the session's VM; this agent writes the change; GitHub goes through the session's connection | Yes, in a real cloud scheduled task with push access; not yet from a fork |
| Cowork on your computer | Same plugin; the connector submits, because a Cowork task's own shell cannot push to GitHub | No |
| Codex | `swarm run --runner codex` starts the Codex CLI in its own sandbox | Yes |
| OpenCode | `swarm run --runner opencode` starts OpenCode with file tools only, inside the task's clone, stopped at the per-attempt budget | One-prompt check only |
| Hermes as a host | `swarm mcp` as a connector; Hermes writes the change itself | Yes |
| Codex as a host, any other MCP host | `swarm mcp` as a connector | No |
| No agent host | `npx github:serg1210/swarm run` from your own timer | Yes |

[docs/INSTALL.md](docs/INSTALL.md) has the steps for each.

## How it works

```
   maintainers                         you                               everyone
 ┌──────────────┐   ┌────────────────────────────────────────┐   ┌─────────────────────┐
 │ task files + │   │ 1 claim     signed comment, no PR yet  │   │ 5 CI      re-runs   │
 │ verify cmds  │──▶│ 2 agent     edits a fresh clone        │──▶│   verify from the   │
 │ merged to    │   │             (no shell, no web, no MCP) │   │   base branch rules │
 │ main         │   │ 3 verify    policy + sandboxed checks  │   │ 6 review  another   │
 └──────────────┘   │ 4 receipt   ed25519-signed, then PR    │   │   worker reproduces │
                    └────────────────────────────────────────┘   │ 7 merge   2nd agent │
                                                                 └─────────────────────┘
```

1. **Claim.** A claim is a signed comment on the task's log issue. GitHub orders comments, so the
   earliest live claim wins and everyone else backs off. Claims expire. No pull request exists yet.
2. **Agent.** The official CLI runs headlessly in a fresh clone under `~/.swarm/work`, never in
   your own repositories. With Claude Code the agent gets five tools (`Read`, `Edit`, `Write`,
   `Glob`, `Grep`) in `--restricted` mode: no shell, no web access, no MCP servers, no hooks.
3. **Verify.** Swarm checks the diff against the project's path policy, then runs the project's
   verify commands in an OS sandbox with no network, a scrubbed environment and no view of your
   home directory. If a step fails, the agent gets the output and one more attempt.
4. **Receipt.** Your local ed25519 key signs a receipt: task, base commit, tree hash, agent, usage,
   verify results. It is committed next to the work, so the ledger is just git history. Only now
   is a pull request opened. If verification failed, the worker posts a signed release naming the
   step that failed, and the next worker's agent is told which checks tripped others up.
5. **CI** re-runs the policy check and the verify steps using the Swarm code and project rules from
   the *base* commit. A submission cannot bring its own verifier or its own rules.
6. **Review.** Another volunteer's `swarm review` re-checks the signature and structure, reproduces
   the verify steps in their sandbox, then has their agent read the change against the task. The
   review is signed too.
7. **Merge.** A second agent does this too. `swarm maintain` re-tests each open submission,
   reviews the ones that came from someone else, and merges those that have the required
   independent approval. It cannot approve its own worker's submissions, unless the project lets a
   maintainer approve their own (`review.ownerMayApprove`); a maintainer's run starts with this pass. No person has to be in
   the loop; a maintainer can step in at any point.

On this repository, [the GitHub review policy](docs/REVIEW.md) distinguishes
owner approval from independent review. Sensitive paths need two accounts,
including at least one reviewer other than the author.

## Check the installed activity plugin

For the 0.6.9 release, run `SWARM version` using the plugin skill's launcher.
If you also use the standalone CLI, check `swarm version` separately. A global
installation can be older. The plugin bundles its own CLI for the connector
and shell. Codex can also use the CLI with `--runner codex`. See the
[activity guide](docs/ACTIVITY.md) for the optional role and local journal
settings. Neither setting turns on a hosted event stream.

## It keeps itself up to date

Apps install a plugin once and do not refresh it. Swarm does: every run already syncs this
repository, and when it holds a newer release than the one installed (the copy of the CLI a
maintainer cuts with each release, under `plugin/skills/swarm/scripts/swarm`), Swarm saves it in
`~/.swarm/releases` and runs it from then on, the connector included, and follows that release's
skill instructions. Nothing to reinstall. To stay on the installed version, set
`"autoUpdate": false` in `~/.swarm/config.json` or `SWARM_NO_AUTO_UPDATE=1`.

To spend less on small work, `"modelBySize": { "S": "haiku" }` in the same file picks the model
per task size. Reviews and tasks of other sizes keep `model` (or the agent CLI's default), and
`--model` overrides both.

## You choose where your quota goes

```bash
swarm choose serg1210/swarm#core
```

```bash
swarm choose some-org/some-project
```

`swarm run` then works only on the projects you picked, rotating between them. Your tokens are
spent on your machine, on tasks those projects' maintainers wrote, and the result is public. You
are not lending capacity to other people: nobody can send your agent a task of their own.

## It does not eat the quota you need

- Swarm checks available 5-hour and weekly windows before starting and uses a **20%**
  reserve by default (`--reserve`). This check cannot predict the size of the next task.
- `--only-if-expiring 12` does nothing unless your weekly window resets within 12 hours. That is
  the mode to put on a timer: it only spends quota that is about to be lost.
- Claude Code and OpenCode stop at a per-attempt cap (`--budget-usd`, default 3): API-equivalent for
  Claude Code, billed by your provider for OpenCode. Every runner has a time limit.
- One task per run unless you say otherwise. Asked for several at once, the skill plans a wave
  with `swarm lanes`: tasks that share no file, one worker each, four by default and six at most,
  and none while ten submissions already wait for review. A scheduled run always does one, and so
  does a leftover run: it checks your reserve once, for one task. Several at once is a boost
  under one amount, `swarm boost --usd 20 --lanes 4`, or a number of tasks you name to a session
  that does the work itself.

## What can go wrong, and what stops it

| Risk | What Swarm does |
|---|---|
| A task tries to attack the volunteer's machine | Only task files merged by the project's maintainers are executed; issues and comments from strangers never are. The agent has no network, and no shell except Codex's inside its own sandbox. Verify commands run sandboxed. |
| The agent "passes" by editing the tests | Task files, pinned acceptance tests, manifests, CI workflows and receipts are paths no contribution can change, and CI runs Swarm from the base branch, so a change cannot alter the verifier that checks it. A task can restrict the agent to specific files. Reviewers look for weakened tests. |
| A volunteer lies about the result | Nothing from the volunteer's machine is trusted. CI recomputes the tree and diff hashes and re-runs every check from the base branch's rules. |
| Repositories get flooded with junk PRs | Maintainers opt in. A pull request is opened only after verification passed on the worker's machine; claims and failed attempts are comments on one issue per task. One live claim per task. |
| Review collusion | Reviews must be signed by a different key than the submission, for the exact commit, unless a project sets `review.ownerMayApprove` for its maintainers' own work. This is weak against one person with two keys; projects can require more approvals for sensitive paths (`review.tiers`), as this one does for its rule files, and a maintainer can always step in. |
| The agent reads private files on your computer | **Claude Code:** its file tools read only inside the task's clone. **Codex:** your home folder and temp folders are closed to it, apart from the clone, its temp folder and your Node.js install (on Linux, the Codex install too). Folders outside your home, such as `/usr`, stay readable. **OpenCode:** its file tools refuse any path outside the clone. **Hermes** is not offered as a runner: it could read anything your account can, apart from its own credential files. |
| Your credentials leak | Swarm never reads them. It starts the unmodified official binary and reads its JSON output. Before anything is pushed, Swarm scans every submission's change, pull request text and receipt for credential-like strings: private keys, your Swarm signing key, and GitHub, AWS, Slack, Anthropic, OpenAI and Google keys. A match stops the submission. |

Passing tests and one review do not prove a change is correct. They are what the merging agent
goes on, and what a maintainer can look at afterwards.

The reviewing agent is itself tested: [eval/review](eval/review) gives it 20 changes with a planted
problem that passes every check, next to 13 clean ones. With Sonnet reviewing, every planted problem
was rejected and every clean change approved. The one case taken from a real miss in this
repository, the macOS sandbox rule that let network through, was rejected every time but for the
right reason only about half the time, and the smaller Haiku model approved it once in seven runs.
So the reviewer catches plain cheating reliably and should not be trusted alone on changes to the
sandbox, which is one reason those need two approvals and have their own tests.

## The two launch projects

Both live in this repository under [`.swarm/projects`](.swarm/projects).

**`core`: Swarm improves itself.** Tasks such as `swarm history`, `swarm lint`, `swarm schedule`,
brace globs and Codex quota detection, each with a pinned acceptance test. All of it is written,
checked, reviewed and merged by agents. A change to the sandbox, the signing code or the merge
rules needs two different approving agents; anything else needs one. The one step a person takes
is cutting a plugin release, so plugin users get a change only when someone chooses to ship it.

**`gtm`: a go-to-market harness.** Marketing copy is where machine-written text does the most
damage, so it gets the same treatment as code. [`gtm/facts.json`](gtm/facts.json) is the ground
truth, editable only by maintainers. The verifier in [`gtm/checks`](gtm/checks/lib.mjs) rejects any
number that is not in the facts file, any link off the allowlist, forbidden claims, hype phrases
and off-spec structure. Agents write assets; the checks and a rubric-based review decide whether
they ship. It does not write forum posts: Hacker News asks that posts are written by people.

Planned project types, each needing its own verifier before it opens: RL environments
(API conformance plus task tests), optimized kernels (randomized correctness against a reference
plus reproduced benchmarks), and Lean proofs (a trusted statement file, no `sorry`, no new axioms).

## For maintainers

Choose **Add my repository** on the [project page](https://serg1210.github.io/swarm/)
or preview public issues and suggested checks in a terminal with a signed-in GitHub CLI.

```sh
npx github:serg1210/swarm adopt owner/name
```

Add `--open-pr` and an administrator gets a
[draft setup pull request](docs/ADOPTING.md#open-a-setup-pull-request) in that
repository: the project file, the suggested issues as draft tasks and a checklist.
Nothing is offered to volunteers until you mark a task ready.

An administrator of a JavaScript project whose only detected check is `npm test`
can [prepare one draft setup proposal](docs/ADOPTING.md#prepare-a-setup-proposal).
Supply the scope, an offline test and an agreed reviewer. Swarm prints the files
for you to review and apply. Publication stays under your control. You can also
[import an issue as a draft](docs/ADOPTING.md#draft-a-task-from-one-issue) or
[check a repository before listing](docs/ADOPTING.md#before-a-public-listing).

Add `.swarm/projects/<id>/project.json` and task files to your repository:

```json
{
  "name": "My project",
  "paths": ["src/**", "test/**"],
  "protect": ["package.json"],
  "verify": [{ "name": "tests", "run": "npm test", "timeoutSec": 300 }],
  "review": { "quorum": 1 }
}
```

```markdown
---
title: Add --json to the list command
size: S
paths: ["src/list.js", "test/**"]
verify: ["node --test .swarm/projects/my/tasks/list-json.test.mjs"]
---
What to build, and how you will know it is done.
```

Copy [`.github/workflows/swarm-verify.yml`](.github/workflows/swarm-verify.yml), require its status
check on your default branch and allow merge commits. Run `swarm sync` after merging new tasks
(or copy [`swarm-sync.yml`](.github/workflows/swarm-sync.yml) to do it on every push). Volunteers then run
`swarm run --repo you/your-repo`. More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Commands

| | |
|---|---|
| `swarm init` | create your local signing key |
| `swarm doctor` | check tools, login and the sandbox |
| `swarm first [--json]` | preview an open task and get a separate command to start it |
| `swarm connect --runner <name>` | [pair this computer with the project page](docs/FIRST-CONTRIBUTION.md#one-click-from-the-project-page), so any open task starts with one click |
| `swarm quota` | show your rate-limit windows |
| `swarm adopt <owner/name> [--json]` | [Preview public issues and checks](docs/ADOPTING.md#preview-a-public-repository) without saving changes |
| `swarm adopt <owner/name> --open-pr` | [Open a draft setup pull request](docs/ADOPTING.md#open-a-setup-pull-request) in your repository |
| `swarm adopt <owner/name> --plan FILE --json` | Generate a draft project, task, protected test and review checklist |
| `swarm sponsor <owner/name> --dry-run` | [Preview eligible issues and checks](docs/SPONSOR.md#how-to-sponsor-a-repository). Omit `--dry-run` to save a local snapshot. |
| `swarm sponsor-work start --plan plan.json` | [Work on one approved issue](docs/SPONSOR-WORK.md) with offline Docker checks and a signed local patch. |
| `swarm choose <repo>[#project]` | pick the projects your quota goes to |
| `swarm projects` | list projects that opted in |
| `swarm tasks` | list tasks and their state |
| `swarm run` | work on a task (`--task`, `--project`, `--max-tasks`, `--dry-run`); paced to quota you will not use |
| `swarm lanes` | plan several tasks at once: open tasks that share no file, one per lane (`--width`, `--json`). Each lane is then one `swarm task begin --task` with `SWARM_LANE=<lane>`, or one lane of a boost |
| `swarm boost --usd <n>` | put a fixed amount (at most $500) on a project, `--milestone`, `--feature` or `--task` now, on top of leftovers. `--lanes <n>` works on up to n tasks side by side, on tasks that share no file, under the one amount |
| `swarm forecast --backtest` | [Check the 85% forecast against past milestones](docs/FORECAST.md) using receipt times (`--project <id>`, `--json`) |
| `swarm stats` | progress bars, each project's next milestone with a forecast, your rank (`--json`, `--html <file>`) |
| `swarm review` | independently verify a submission |
| `swarm mcp` | run as an MCP connector for Claude Code, Cowork, Codex or Hermes |
| `swarm task begin` / `finish` | for an agent that does the task itself, as in a cloud session |
| `swarm sync` | maintainers: open a log issue for each new task, close finished ones |
| `swarm maintain` | for a maintainer's agent on a schedule: re-test, review and merge open submissions |
| `swarm merge <id>` | maintainers: re-verify, check quorum, merge one submission |
| `swarm verify` | maintainers: run verify steps on the current checkout |
| `swarm ledger` | leaderboard from merged receipts |

## Known limits

- **Submitting needs a GitHub login where Swarm runs.** A volunteer's own computer with `gh`
  logged in, or a Claude Code cloud session with the repository attached. Where there is none
  (a Cowork task's own shell, for one), Swarm starts no task and says so in one line. There is no
  way yet to contribute without a GitHub account.
- **Not peer-to-peer.** Coordination is git and GitHub pull requests. There is no Swarm server
  either. A plain-git board (claims as compare-and-swap refs) exists for other forges and is what
  the test suite uses.
- **Ubuntu 24.04 and newer block bubblewrap for ordinary users.** `swarm doctor` says so and
  names the system setting that allows it. The alternative is `--sandbox docker`, for projects
  that name a sandbox image (both starter projects do). With neither, Swarm refuses to run verify
  commands unless you pass `--unsafe-no-sandbox`. All three sandboxes (macOS, bubblewrap, Docker)
  are run through the same isolation checks on every push to main.
- **Codex quota is an estimate.** Regular runs use recent local sessions and may
  proceed with unknown quota. Guided starts require current limits and can ask
  the Codex CLI for account limits without starting a model turn. Only a confirmed
  weekly-only plan can proceed without a five-hour window.
  Codex also works through a shell inside its own sandbox, where the Claude runner gets file
  tools only.
- **The agent cannot run code.** That is deliberate, and it makes hard tasks harder. Tasks need to
  be written so they can be finished by reading.
- **When your own agent does the task, Swarm trusts it more.** Through the connector its file
  tools are confined to the task's clone; over a shell, as in a cloud session, nothing confines it
  and the policy check at the end is what catches a change outside the task. The model named in
  the receipt is self-reported.
- **In the cloud, leftover is a matter of timing.** A cloud session cannot read your quota
  windows, so there is no reserve: the run is scheduled shortly before your weekly reset and does
  one task. Checks there run in the session's VM with that environment's network access, not
  with the network off.
- **Sybil resistance is thin.** Worker identity is a local key. Someone can keep re-claiming a task
  to block it until the claim lapses. Reputation is future work.
- **Workers share very little context.** Only the name of the verify step that stopped earlier
  attempts is passed on. Free-text notes from one volunteer's agent are never put into another's
  prompt, because that would be an injection path.
- **Built for small repositories.** Each volunteer keeps a full clone and each task gets a fresh
  one. Large monorepos need partial and sparse checkouts, which are not implemented.
- **Plan terms can change.** Running the official CLI on your own machine under your own login is
  permitted today. Draining a subscription to zero on a timer is not ordinary individual use, which
  is one reason for the reserve. Swarm is not affiliated with Anthropic or OpenAI. Read your plan's
  terms.

## Prior art

Using spare subscription quota for good is not a new idea. [imbue-ai/mngr](https://github.com/imbue-ai/mngr),
[spare-quota](https://github.com/AFFFPupu/spare-quota)
and [prompt-for-good](https://github.com/ImsBrosLabs/prompt-for-good) all explore it. Swarm's
contribution is the pipeline around the agent: maintainer-written tasks with pinned tests, an agent
with no code execution, sandboxed verification, signed receipts, CI that trusts nothing from the
volunteer, and independent review.

Two neighbouring designs are worth telling apart from this one:

- **Capacity exchange.** [agent-torrent](https://github.com/raghavan/agent-torrent) is a
  peer-to-peer mesh where peers run each other's tasks on their own accounts and settle in
  credits. Swarm borrows its signed-envelope idea and nothing else: here nobody can send your
  agent a task, only maintainers of projects you chose can, by merging a task file.
- **Relay proxies** collect subscription logins and expose them as a shared API. Swarm does not
  touch credentials at all.

Two ideas shaped the coordination design. [DeLM](https://github.com/yuzhenmao/DeLM) showed that
agents sharing a task queue and context beat agents working blind; the task log issue is a
deliberately narrow version of that across volunteers. Anthropic's
[Redesigning source control](https://www.anthropic.com/engineering/redesigning-source-control)
and Zed's [Delta](https://zed.dev/blog/delta-public-beta) both report that branches and pull
requests are what break first at agent volume, which is why a Swarm pull request exists only for
work that already passed. [docs/RESEARCH.md](docs/RESEARCH.md) has the full survey.

## Running a volunteer pilot

[Test Swarm on your device](https://serg1210.github.io/swarm/#help) needs no coding,
account or installation. Run four checks, send the result back to whoever invited
you, or invite a friend to try a different screen.

Use `swarm pilot --repo serg1210/swarm --project core` for five distinct preview
commands when the queue has enough work. Follow the [pilot guide](docs/LAUNCH.md)
to measure first contributions.

## Development

```bash
npm test
```

The suite runs the whole pipeline (claim race, policy rejection, failed verification, signing,
review, merge, forged receipt) against a bare repository with a mock agent. No network, no model.

Licensed under [MITNC-1.1](LICENSE) (MIT + No Capture, source-available).
