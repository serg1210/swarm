# Pilot test

Start with the [five-person preview and reporting guide](LAUNCH.md). The
[plugin scenarios](#for-testers) below are optional.

## Count first contributions and repeat requests

Use the [pilot decision criteria](ISSUE-TO-REPEAT.md) to decide whether to
invite another group. Ask volunteers and maintainers for permission before
recording outcomes. Respect declines. Keep the log outside Git, share only
totals and delete the log when the study ends. Leave out names, credentials,
prompts and session output. The offline command reads only the supplied file.
The organizer must confirm the events, including independent review and the
maintainer's request.

Save this synthetic example as `$HOME/pilot.json`.

```json
{
  "attempts": [
    {
      "slot": 1, "unaided": true,
      "startedAt": "2026-12-01T09:06:00Z",
      "verifiedPrAt": "2026-12-01T09:14:00Z",
      "verifiedPR": "https://github.com/example/demo/pull/1",
      "minutes": 14,
      "mergedAt": "2026-12-02T08:00:00Z", "independent": true
    },
    {"slot": 2, "unaided": false}
  ],
  "adoptions": [
    {
      "repo": "example/demo", "issue": 7,
      "mergedAt": "2026-12-02T08:00:00Z", "setupMinutes": 4,
      "next": {"issue": 9, "requestedAt": "2026-12-08T15:00:00Z"}
    }
  ]
}
```

From a Swarm source checkout, run

```sh
node src/pilot-outcomes.mjs "$HOME/pilot.json" 2026-12-09T08:00:00Z
```

The example produces these aggregate counts.

```json
{"invited":2,"unaided":1,"started":1,"verifiedPrs":1,"independentMerges24h":1,"repeated":1,"pending":0,"expired":0,"setupMinutes":4}
```

- **Attempts** — Keep one anonymous row per invitation, including failed
  previews and declines. Set `unaided` to true only for an unassisted preview.
  Add `startedAt` when the volunteer starts and `verifiedPrAt` when the PR's
  check passes. On merge, add `mergedAt` and set `independent` to true only
  after confirming independent review. An independent merge within 24 hours
  of verification counts, including the exact boundary. Omit fields for steps
  the volunteer never reached. For a standalone log you can omit `slot`,
  `verifiedPR` and `minutes` throughout. When reusing a five-person log, keep
  the [original slot, PR link and timing rules](LAUNCH.md).
- **Adoptions** — Use one row per external public `repo` (owner/name) after
  its first independently verified outside contribution merges. Record the
  positive `issue` number, `mergedAt` and active maintainer `setupMinutes`.
  The report sums those minutes across repositories. Add `next` only for a
  confirmed maintainer request with an issue number and `requestedAt`.
  A different issue requested after the merge and within 168 hours counts
  as repeated. Without a qualifying request, the window stays pending until
  it expires at 168 hours.
- **Reporting time** — Use UTC timestamps ending in Z. The command ignores
  requests after the supplied cutoff. A cutoff before any recorded attempt
  event or first merge is invalid. In the example, moving the cutoff to
  `2026-12-07T08:00:00Z` changes the result from repeated to pending.

## For testers

It takes about 20 minutes. You need Claude Code with a paid plan, Node 20 or newer, `git`, and the
[`gh`](https://cli.github.com) CLI logged in (`gh auth status`).

**Before you start, know what it does.** Swarm will:

- create a folder `~/.swarm` on your machine (a signing key, clones of the project);
- fork `serg1210/swarm` on your GitHub account;
- post a comment on a public task issue and open a public pull request, both under your name;
- spend a small amount of your Claude quota. Our own two runs cost $0.07 and $0.11
  API-equivalent on Sonnet. Each run is capped at $3 and does one task.

It does not read your Claude credentials, and the agent that writes the change has no shell and
no network. To remove everything afterwards: `/plugin uninstall swarm`, delete `~/.swarm`, and
delete the fork on GitHub.

### 1. Install

In Claude Code:

```
/plugin install swarm --marketplace serg1210/swarm
```

If that fails, note the message and use the fallback so you can still test the rest:

```bash
npx -y github:serg1210/swarm doctor
```

### 2. Set up and choose a project

Say: **set up Swarm**

You should be shown the projects that opted in and asked to choose. Pick either one. Say no to
scheduling for now.

### 3. One donation run

Say: **donate quota with Swarm**

Expect a few minutes. It should end with a pull request link. Open the link and check that the
pull request is from your fork and that a check called `verify` appears on it. The check may wait
for the repository owner to approve it, because it is your first contribution here; that is
GitHub's rule, not a failure.

Fallback without the plugin:

```bash
npx -y github:serg1210/swarm run
```

### 4. Review someone else's submission

Once a colleague's pull request exists, say: **review a Swarm submission**

Swarm reruns the project's checks on your machine, has Claude read the change, and posts a signed
review as a comment. This is the first time a review will come from a genuinely different person.

### 5 and 6. Optional: scheduled runs

Only if you want to. Say **schedule Swarm** and follow it for a daily run on your computer, or
follow "Claude Code in the cloud" in [INSTALL.md](INSTALL.md) for a cloud run. The cloud path has
never been run for real, so a failure there is expected information.

### Report

If you choose to [open a public pilot report](https://github.com/serg1210/swarm/issues/new?template=pilot-report.yml),
describe what you tried and where you stopped. Leave out private data and raw logs.

## For the person running the pilot

**Before inviting people**

Check how much work is open right before you send invitations. Install the command first with
`npm install -g github:serg1210/swarm`, then run

```sh
swarm supply --json
swarm pilot --repo serg1210/swarm --project core
```

The first command counts the small open tasks across all listed projects. `count` leaves out any
repository named under `unreachable`. The second prepares up to five previews, each for a
different task in this project. Give each person a different one.

The plan reserves nothing. Anyone can claim a task after you run it, so run it again if a preview
stops working. When fewer than five previews are available, wait for tasks to open up or
[replenish the queue](EMPTY-QUEUE-INTAKE.md) before inviting a full group.

- Do not add testers as collaborators on the repository. Without push access they exercise the
  fork path, which is the point. One tester with push access is enough as a comparison.
- Five people is one full group. Each run takes one task until it merges.
- Decide who tries the cloud run. One or two people is enough.

**While it runs**

- GitHub holds the `verify` workflow on a first-time contributor's pull request until you click
  **Approve and run** on that pull request. Check for held runs, or testers will see no check.
- Let an agent handle review and merging: this re-tests every open submission, reviews the ones
  from other people, and merges those with an independent approval.

```bash
npx -y github:serg1210/swarm maintain
```

- Reports arrive as issues titled `[pilot]`.

**What a pass looks like**

| Question | How you will know |
|---|---|
| Does the plugin install from the marketplace? | Step 1 reports |
| Does "set up Swarm" lead someone to a chosen project without help? | Step 2 reports, and the "confusing" field |
| Does a run from a fork end in a pull request? | Pull requests whose head is a tester's fork |
| Does CI pass on a fork pull request? | The `verify` check on those pull requests |
| Do two people racing for a task both end well? | One claims, the other is told and gets a different task |
| Does an independent review work? | A signed review comment from a different person than the submitter |
| Does it work on Linux and on Windows with WSL? | Operating system field; only macOS is tested so far |
| What does it cost people on their default model? | An optional reported API-equivalent amount |
| Does a cloud run work at all? | Step 6 reports |

**Known gaps going in**

- Submitting from a fork: written, never run.
- Linux sandbox (bubblewrap): written, never run. On Linux without bubblewrap Swarm refuses to
  run a project's checks; that refusal is correct behaviour and worth a report.
- Windows without WSL: not supported.
- Cloud sessions: run only on a laptop standing in for one.
