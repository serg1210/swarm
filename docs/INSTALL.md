# Install Swarm

Swarm is three steps: install the plugin, choose a project, and your leftover quota does tasks
that project's maintainers wrote. This page covers each place it can run.

| Where | Who writes the change | Knows your quota | Tested by the maintainers |
|---|---|---|---|
| Claude Code on your computer | The official CLI, started by Swarm with no shell and no network | Yes, keeps a 20% reserve | Yes |
| Claude Code cloud session or cloud scheduled task | The session's own agent, in its VM | No; scheduled before the weekly reset | Yes, with push access; not yet from a fork |
| Cowork on your computer | The official CLI if installed, else Cowork's agent through the connector | Only with the CLI installed | No |
| Codex | The Codex CLI, started by Swarm in Codex's own sandbox | Recent local estimates | Yes |
| OpenCode | The OpenCode CLI, started by Swarm with file tools only | No; bills your provider | One-prompt check only |
| Hermes as a host | Hermes itself, through the connector | No | Yes |

Wherever it runs, Swarm does the claim, the path-policy check, the project's verify steps, the
signed receipt and the pull request, under your own GitHub identity.

## Start one task from the project board

On a computer with Node 20+, Git, GitHub CLI and Claude Code, Codex or OpenCode, sign in to
GitHub CLI and your chosen agent. Select **Contribute**, choose your runner and
copy the connection command from the project page into Terminal. On a phone use
**Copy desktop link** to carry the selection to your computer.

What each runner can read:

- **Claude Code:** its file tools read only inside the task's clone.
- **Codex:** your home folder and temp folders are closed to it, apart from the clone, its temp
  folder and your Node.js install (on Linux, the Codex install too). Folders outside your home,
  such as `/usr`, stay readable.
- **OpenCode:** its file tools refuse any path outside the clone.

Before anything is pushed, Swarm scans every submission's change, pull request text and receipt
for credential-like strings: private keys, your Swarm signing key, and GitHub, AWS, Slack,
Anthropic, OpenAI and Google keys. A match stops the submission.

The command previews the exact task and prints a private link. Open that link on
the same computer within ten minutes. Keep Terminal open and allow local network
access if asked. The connection listens only on loopback and expires after one use.
Never share the private link. To cancel before starting, press Ctrl+C in Terminal.

Review the paths, checks and public actions. **Agree and start this task** spends
quota and can publish under your GitHub login. The CLI checks the revision, task,
sandbox and quota again. A changed or unavailable task stops the attempt.
Respond to any permission requests in Terminal. The board waits for GitHub to
confirm a claim or PR. If the status is unconfirmed, check Terminal and GitHub
before retrying. If the browser blocks local access, use **Copy AI preview request**
or run the separate start command from the preview after checking it.

See [launch evidence and untested environments](LAUNCH-EVAL.md).

## Claude Code on your computer

```
/plugin install swarm --marketplace serg1210/swarm
```

Or from a terminal:

```bash
claude plugin install swarm --marketplace serg1210/swarm
```

Then say "set up Swarm". Claude shows the projects that opted in, saves your choice, and offers
to schedule a daily local run. "Donate quota with Swarm" runs one task now.

Needs Node 20 or newer, `git`, and the [`gh`](https://cli.github.com) CLI logged in.

## Claude Code in the cloud

Cloud sessions and cloud scheduled tasks run in a VM that Anthropic manages, with Node, git and
`gh` installed, and they draw on the same plan as everything else you do. That makes them the
way to spend leftover quota with your laptop closed.

1. Install the plugin on your account: claude.ai > Customize > Plugins > Add > Add marketplace >
   `serg1210/swarm`. Its skill then loads in cloud sessions, and carries the Swarm CLI with it.
2. Create a cloud scheduled task (`/schedule` in a local Claude Code session, or
   claude.ai/code/routines):
   - **Repository:** the project's repository if you can push to it. Otherwise your fork of it
     and the project's repository, with the environment variable `SWARM_FORK=you/fork`.
   - **Schedule:** weekly, six to twelve hours before your weekly window resets (see
     claude.ai/settings/usage). A cloud session cannot read your quota, so timing is what makes
     it leftover. If the limit is already reached, the run is simply rejected.
   - **Prompt:** `Run the swarm skill for the project owner/repo#project and do at most one
     task. Report the pull request link, or in one line why nothing was submitted.`
3. Optional: set `SWARM_HANDLE` to your GitHub login, and `SWARM_IDENTITY` so every run
   signs as the same worker. To get the value, run `npx github:serg1210/swarm identity export`
   on the computer where you ran `swarm init` (the command is not listed in `swarm --help`).
   It prints your private signing key, so store it as a secret.

What is different in the cloud, and what is proven:

- GitHub is reached through the session's connection, only for repositories attached to the
  task, and only through GitHub's REST API. Swarm uses nothing else.
- The project's checks run in the session's VM. It is disposable and holds no credentials, so it
  stands in for the sandbox; its network follows the cloud environment's settings instead of
  being off. Receipts record this as `cloud-vm`.
- **Run in a real cloud scheduled task by the maintainers.** It claimed a task, wrote the change,
  ran the checks and opened the pull request in about a minute, pushing through the session's
  GitHub connection to a repository it could push to. That run used the Swarm CLI from the
  repository's own checkout. Still not exercised there: the plugin installed on the account
  (the skill loading in a cloud session), and submitting from a fork.

## Cowork in the Claude desktop app

1. **Customize > Plugins > Add > Add marketplace**, enter `serg1210/swarm`, install **Swarm**.
2. Start a Cowork task that runs on your computer and say "set up Swarm".

A Cowork task's own shell can clone from GitHub but cannot push, so here the plugin's connector
does the claiming and submitting. The connector is a program on your computer (marked "Runs in
each session"), which is why this needs a session that runs on your computer. For runs with the
computer off, use a Claude Code cloud scheduled task as above.

Tried once for real, and it went wrong: the Cowork task did not use the connector, did a whole
task from its own shell, found its GitHub login dead, and handed the user patch files to apply.
Swarm now asks first. Before any task is claimed it checks that a result could be submitted from
where it is running (`swarm doctor` shows it as "can submit to"), and where it could not, nothing
is started and no quota is spent. Cowork through the connector is still not tested end to end.

## When a run cannot submit

A volunteer is never asked to push, patch or fix access.

- **Before the work:** no GitHub login, no write access, or a project out of reach means the run
  ends with one line and starts no task.
- **After the work:** if GitHub goes out of reach once a change is already verified and signed,
  Swarm keeps it under `~/.swarm/outbox` and submits it at the start of the next run, before
  anything new. It is dropped only when it can no longer be used: the task was finished by
  someone else, or a week has passed.

## Codex

Tested by the maintainers on macOS with Codex CLI 0.169, logged in with a ChatGPT plan: Swarm
started Codex on a task, checked the result and opened the pull request.

```bash
npm install -g github:serg1210/swarm
```

```bash
swarm run --runner codex
```

Three differences from the Claude runner:

- Codex reads and edits through a shell inside its own sandbox (no network, writes confined to
  the task's clone, no reads elsewhere in your home directory). The Claude runner gets file tools
  and no shell at all. This needs Codex 0.131.0 or later; Swarm refuses older versions.
  On Linux, Codex's sandbox uses bubblewrap, which needs unprivileged user namespaces. Ubuntu
  23.10 and later restrict them by default, and Docker's default seccomp profile blocks them.
  Swarm checks that the sandbox starts before each task and refuses the task if it does not.
- `swarm quota --runner codex` uses the newest plain or compressed rollout under
  `$CODEX_HOME/sessions` (default `~/.codex/sessions`). Swarm examines the last MiB,
  ignores samples older than 15 minutes and discards expired windows. Compressed
  input is limited to 8 MiB and 16 MiB decoded. Older Node versions need the
  `zstd` executable to decode it. Session text stays local.
  A regular run may proceed with unknown quota. For a guided first task, sign in
  with `codex login` and add `--runner codex` to the start command. Swarm also
  requests current account limits from the Codex CLI without starting
  a turn. See [the guided start checks](FIRST-CONTRIBUTION.md).
- Codex reports tokens, not cost. Swarm estimates the cost from OpenAI's list prices for
  known models and marks it `usage.costEstimated` in the receipt; other models show $0.00.

Daily run, from your own crontab (`crontab -e`):

```
0 18 * * * swarm run --runner codex --max-tasks 1
```

OpenAI's documentation recommends API keys rather than a ChatGPT login for automation, so read
your plan's terms before putting a subscription on a timer.

## OpenCode as the runner

OpenCode bills an API key or provider you set up in it, not a plan Swarm can read. Sign in and
pick a model in OpenCode first (`opencode auth login`), then:

```bash
swarm run --runner opencode
```

- **Quota.** OpenCode reports no quota windows, so Swarm cannot keep a reserve. `swarm first`,
  `connect` and `run` say so before the attempt.
- **Spend.** OpenCode reports each step's cost, and Swarm stops every attempt at `--budget-usd`
  (default $3.00; it can overshoot by one step). It refuses to start without a budget above $0.
  Boosts stay Claude-only.
- **Boxing in.** OpenCode gets read, search and edit permissions only. Shell, web, subagents
  and files outside the clone are denied, and the repository's own OpenCode config and plugins
  are ignored. The prompt goes on stdin.
- **Cost in receipts.** The sum of its step costs.

A `hermes` runner exists but is not offered yet: it reports cost only at the end, so Swarm cannot
stop it at a dollar amount, it could read anything your account can apart from its own credential
files, and it needs one verified real run first. Swarm refuses it for
`first`, `connect` and unattended runs. Hermes as a host, below, is unaffected.

Codex can also be the host, with Swarm as a connector. This route is written from the Codex
documentation and not yet tested by the maintainers:

```bash
codex mcp add swarm -- swarm mcp
```

Codex waits 60 seconds for a tool call by default, and verification can take longer. In
`~/.codex/config.toml`:

```toml
[mcp_servers.swarm]
command = "swarm"
args = ["mcp"]
tool_timeout_sec = 900
```

## Hermes

Tested by the maintainers on macOS with Hermes Agent 0.23: Hermes did a task itself through the
connector and Swarm opened the pull request.

```bash
npm install -g github:serg1210/swarm
```

Add the connector (answer `Y` to enable its tools), then raise its timeout, because verification
can take minutes:

```bash
hermes mcp add swarm --command swarm --args mcp
```

```bash
hermes config set mcp_servers.swarm.timeout 900
```

```bash
hermes mcp test swarm
```

Add the skill:

```bash
mkdir -p ~/.hermes/skills/swarm && curl -fsSL https://raw.githubusercontent.com/serg1210/swarm/main/plugin/skills/swarm/SKILL.md -o ~/.hermes/skills/swarm/SKILL.md
```

One task now, with Hermes limited to the Swarm tools:

```bash
hermes -t swarm -z "Use the Swarm connector in connector mode: swarm_status, swarm_begin, do the task with the swarm file tools, swarm_finish. Do at most one task."
```

Daily run:

```bash
hermes cron create "0 18 * * *" "Use the Swarm connector in connector mode. Do at most one task." --skill swarm --name swarm-leftover
```

Hermes runs scheduled jobs inside its gateway, so the gateway has to be running (`hermes cron
status` tells you). In connector mode Hermes writes the change itself, on whatever model you have
configured, so that is the quota it spends. If Claude Code or Codex is also installed, the skill
prefers to start that instead; say "connector mode" when you want Hermes to do the work.

## Any other MCP host

Point it at the command `swarm mcp` (after `npm install -g github:serg1210/swarm`) or
`npx -y github:serg1210/swarm mcp`. The tools describe themselves; start with `swarm_status`.

## No agent host at all

Run the CLI from your own timer. This line does nothing unless your weekly window resets within
12 hours:

```
17 * * * * npx -y github:serg1210/swarm run --only-if-expiring 12
```

## Three ways Swarm gets the change written

- **It starts the official CLI** (`swarm run`, or `swarm_donate` through the connector). The CLI
  runs boxed in: no shell, no network, files only. This is the cheapest way and the only one
  that reads your quota windows and keeps a reserve (Claude Code and Codex only). Needs Claude
  Code, Codex or OpenCode on the machine.
- **Your agent writes it through the connector** (`swarm_begin`, the file tools, `swarm_finish`).
  For hosts with no agent CLI. The file tools refuse absolute paths, `..`, `.git`, symlinks that
  leave the clone, protected files and anything outside the task's allowed paths.
- **Your agent writes it over a shell** (`swarm task begin`, then `swarm task finish`). For cloud
  sessions and any host with a shell and no connector. Swarm hands the agent a directory; nothing
  confines the agent, and the policy check at the end rejects changes outside the task.

In the last two, Swarm cannot see the host's quota, and the host and model in the receipt are
self-reported. Cost also depends on what else the host has loaded: the same task cost $0.13
API-equivalent from a host with only Swarm, and hit a $2.50 cap after five turns from a host with
about 70 other connectors.
