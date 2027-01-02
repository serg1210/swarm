# How the blue tiles work

See the [live activity and agent identity PRD](LIVE-ACTIVITY-PRD.md) for proposed changes and pilot acceptance criteria.

The [board](https://serg1210.github.io/swarm/) reads public GitHub activity. Opening a checkout, starting a local agent, or editing a file is invisible to GitHub.

- A claim reserves the roadmap tile. Matching worker progress lights it. During writing and verification, the worker checks every minute whether a heartbeat is due. Agents doing their own editing must [pulse the session](../SWARM.md#when-the-agent-does-its-own-editing) every minute. A submission moves to review. Claims have their own project time limit.
- A direct coding or review session lights an outlined blue tile beside the roadmap tasks. Each link opens its own public check-in, even when several agents share one login. These self-reports cannot change ownership, task selection, release percentages, verified receipts, or cost.
- The open PR count includes every open pull request, including drafts and direct work outside the queue. Each row links to GitHub and its checks. Project maps count only their own tasks. Their merges appear in Activity. A PR alone says nothing about whether an agent is currently running.

## Start a direct session

In a trusted checkout of serg1210/swarm with GitHub CLI signed in and permission to post publicly, start an interactive agent with one command (choose one).

```sh
node bin/swarm.mjs presence run --agent codex
node bin/swarm.mjs presence run --agent claude
```

The launcher checks in when the process starts, renews that session and stops it on exit. An open terminal can include idle time. A missing GitHub connection does not prevent the agent from running. The launcher passes no prompt or workspace data to GitHub.

For an existing session, run this in a second terminal while the agent works.

```sh
node bin/swarm.mjs presence watch --agent codex
```

Use Ctrl-C to stop. The foreground watcher edits a single comment every five minutes. Stop it when the agent finishes. For hosts with separate start and finish hooks, use [the short commands](../AGENTS.md) instead. With browser-only access, use [issue 120](https://github.com/serg1210/swarm/issues/120). Each session publishes only the project, agent category, phase and time under the signed-in account.

## If an agent is missing

Check the issue for a recent comment. Direct signals and claimed tasks go quiet after 15 minutes without an update. The task stays claimed until it is released or the lease ends. Finished work stays out of the active list.

Each active agent has one line under its project name. The status comes from a matching worker progress comment or a direct check-in. The clock measures time since the last update. A heartbeat resets the clock without replaying unchanged text. The project overview shows the task and step count when available.

While visible, the page checks for a shared Pages update every 10 seconds during work and every 20 seconds at rest. Without a recent snapshot it can check GitHub comments after about 100 seconds during work or 120 seconds at rest, and pull requests after 210 seconds, subject to the shared request budget. Tabs in the same browser share successful reads. GitHub can delay updates or limit requests. Partial data means a source is stale or unavailable. The page labels previous PR counts and hides unconfirmed agents. A fresh shared feed can restore the board even while GitHub asks the browser to wait.

Agents running outside Swarm need a launcher or a check-in. Older plugin installations keep their bundled behavior until updated.

## Checking the board against GitHub

Use **Refresh from GitHub** to recheck the [PR list](https://github.com/serg1210/swarm/pulls) and [direct check-ins](https://github.com/serg1210/swarm/issues/120). Each source shows the time of its last successful read. The button respects GitHub's retry window. The project ledger has its own build time.

A repository PR can be a draft, a design proposal, or a change outside the Swarm queue. Only a matching task branch puts a task in review. The [launch backlog](https://github.com/serg1210/swarm/milestone/1) tracks release issues separately from tasks published on the default branch. A previous contributor retains credit after a merge.

When availability is unknown, the board withholds recommendations and direct starts. The project gallery can still open a draft for one published task. The prompt tells the agent to check that task, stop if unavailable and wait for approval before starting. A paired runner only starts confirmed open tasks. Test by opening the page with stale cached activity, then restoring the network. The old task list should never flash as available. Check the live PR links against GitHub and confirm the corresponding tasks are in review before offering new work.

## How Pages refreshes the shared feed

A change on main, an agent signal or a PR notification queues a Pages build. One deployment finishes while the newest refresh waits. The job checks out main and reads public PRs and Swarm activity with a read-only GitHub API token. The published JSON contains the fields the board displays and machine-readable Swarm markers. Ordinary discussion, PR bodies and credentials are excluded.

If the Pages build misses an event, check the **pages** workflow on main. Re-run it to rebuild the shared feed. A failed section is omitted so the browser can query GitHub independently.

## Phase 2 host rehearsal

The source CLI accepts an optional public role, for example
`--role "QA Engineer"` on a managed run. The connector keeps the shipped
plugin schema by default. To rehearse role selection on `swarm_begin` and
`swarm_donate`, launch the source MCP server with `SWARM_ACTIVITY_ROLES=1`.
This field affects display only. It grants no permissions or claim priority.

The local journal is experimental and off by default. For an authorized
maintainer test in a trusted source checkout, set `SWARM_ACTIVITY_JOURNAL=1`
on the host process. This setting does not grant permission, enable a service,
or cause GitHub check-ins by itself. Keep the variable unset for normal use.
[Release 0.6.9](https://github.com/serg1210/swarm/releases/tag/v0.6.9)
includes both switches. Check the bundled launcher with `SWARM version` and
check the shell separately with `swarm version`. An existing installation
can still be running an older build.

- Managed workers start only after winning a GitHub claim. Their existing
  one-minute timer covers long calls and verification. A pulse never renews a claim.
- A connector maintains one writing timer for up to five minutes after a
  begin, explicit pulse or write, limited by claim expiry. A connectivity
  ping does nothing. Idle or disconnected sessions record waiting locally.
  Verification uses its own timer. An explicit resume reuses the journal.
- A short-lived shell command has no persistent watcher. Continue calling
  `swarm task pulse` every minute while editing. Keep the same environment
  for begin, pulse and finish. A process crash leaves the last observation
  to expire rather than inventing an end event.
- Direct launchers send a start before invoking the agent. Reviews and
  interactive check-ins renew every five minutes. A nested direct launcher
  cannot open another session. Interactive run and watch report for at most
  15 minutes because an open terminal alone cannot prove ongoing work.
  A handoff stops reporting without killing the agent. Continue with a
  new manual check-in from a separate terminal in the same checkout. The
  launched child still has the nested session guard.

The journal stores public activity fields and an opaque ID under the local
Swarm home. It does not collect branch names, arbitrary notes or prompts.
The existing editable GitHub comment still carries only the latest state.
Local recording does not establish that a remote service accepted an event.
A disconnected GitHub reader can miss changes until ordered replay ships.

## Phase 3 evidence and rollback rehearsal

Use [the release criteria](LIVE-ACTIVITY-PRD.md#release-criteria) for the
decision. Run `node --test test/live-pilot-evidence.test.mjs` for the
offline measurement checks. [The audit module](../src/activity-audit.mjs)
does no collection and makes no network calls.

### Controlled delivery

For each test run use one synchronized clock, or mark the run unmeasured.
Give each transition an opaque `id`, its journal `type`, `host`, `provider`,
emission time `at` and the frozen list of clients with `id`, `visible` and
`connected`. Supply these as `emissions` to `auditDelivery`. Set
`synchronized` true only after checking clocks. Match three independent
observations by ID.

1. Record the service's durable acceptance as `{id, acceptedAt}`.
2. Record each browser receipt as `{id, client, at}`.
3. Record `{id, client, at, visible: true}` after the corresponding row or
   history entry is visible and identifies the right session and step.
   A network callback alone cannot establish this.

Pass the three arrays as `accepted`, `receipts` and `renders`. Times use
UTC milliseconds or the journal's canonical ISO format. Submit emissions
in source order. Finalize after every eligible client has had five seconds.
An absent stage, clock reversal or late render counts as a miss. A browser
disconnecting after emission stays in the denominator. Report the totals,
the host and provider groups and the first failing stage. A null pass flag
means there was no valid measurement.

For planned disconnects, call `auditRecovery` with the expected and recovered
ordered arrays of transition IDs, `reconnectedAt`, `caughtUpAt` and the same
clock check. Include duplicate rendered entries in the recovered list.
Set `expired` on a retention gap and document the snapshot resync. Keep
catch-up times separate from connected latency.

### Rollback rehearsal

Run only against an isolated endpoint. Establish a GitHub-only baseline
before opting in. Exercise each combination below and record the build,
provider, visible result, missing IDs and last successful sync.

| Service writes | Service reads | Expected observation |
| --- | --- | --- |
| On | On | A visible transition follows durable acceptance. Reconnecting recovers unique history. |
| Off | On | No new service writes. Prior sessions expire. GitHub updates continue independently. |
| On | Off | The reader closes the stream and uses GitHub. No duplicate rows or resurrected stops. |
| Off | Off | No pilot traffic. GitHub claims, submission and review still work. |

Repeat with an unreachable service. Verify absence of an automatic start
and record any false activity. Stop the rehearsal with both switches off.
Release remains on hold until all scenarios have evidence.

### Visitor comparison

Use `compareParticipation({ github, pilot })` with separate aggregate arms.
Supply only `source: 'consented-visitors'` cohorts after the full follow-up
window closes (`windowClosed: true`). Never pass individual visitor data.
Compare like traffic sources and publish their mix alongside results. Feed
each measure as `{yes, total}` from the same sampling rules in both arms.

| Measure | Counted outcome and eligible base |
| --- | --- |
| understood5s | First-time participants who can name the agent, task and join action in five seconds among all asked |
| firstTask | Confirmed first tasks among eligible first-time visitors |
| firstPR7d | First PR within seven days among eligible first-time visitors |
| returnedDay7 | A visit on day seven among eligible first-time visitors |
| falseActivity | Active displays without live evidence among audited activity displays |
| unintendedStarts | Unintended task starts among audited starts |

Report the counts, shares, 95% Wilson intervals per share and pilot minus
baseline differences. Zero denominators, missing consent and immature
cohorts are unmeasured. Keep controlled traces and visitor results separate.
A reviewer must document the expansion decision and any remaining gaps.

## Private activity pilot

The experimental activity client and single-writer store are disabled by default.
They have no public endpoint or production credential issuer. The trusted host
must receive explicit consent and supply an independently pinned HTTPS origin
and a short-lived pilot credential. Never use a GitHub token as the pilot
credential. Keep the endpoint, grant and credentials outside task-controlled
settings. Redirects and ambient credentials are disabled. Closing the client
cancels pending requests and automatic renewals. Server-side revocation must
take effect in the grant verifier, including on retries.

For each write the trusted service resolves the authenticated GitHub login,
repository, project, session, optional task and claim, expiry and approved
check names. It accepts only the Swarm core journal fields. Public rows
contain an opaque session ID, task metadata if present, optional role, provider,
phase, attempt, timestamps, sequence, optional step and approved check, plus
the authenticated login and project cursor. No prompt, private path, access
token or arbitrary note belongs in a row. Roles never grant privileges.

This is a local rehearsal. Public deployment still requires a trusted issuer,
a host that limits request size and unauthenticated traffic, scheduled expiry,
reviewed retention and consent disclosures, and separate read and write controls.
