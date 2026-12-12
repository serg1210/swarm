# Sponsoring a public GitHub repository

**Design and rollout.** A sponsor picks a repository and offers work on issues its maintainers have already
identified. A volunteer chooses whether to spend quota. A separate decision controls whether any
change reaches the maintainers. The source checkout supports discovery, signed local snapshots and
[local work on an approved issue](SPONSOR-WORK.md). Shared coordination and publication remain planned.

The design keeps Git as the coordination store. A local overlay lets anyone evaluate a project
without asking maintainers to install Swarm. A shared, reviewed coordinator is required for
publication because two isolated sponsors cannot reliably enforce one limit. This costs a
review step and can delay submissions when the coordinator is unavailable. Discovery and local
verification still work during that outage.

## How to sponsor a repository

Sign in to GitHub with `gh auth login`. From a Swarm checkout, replace `owner/name` with
a public GitHub repository and preview it first.

```sh
node bin/swarm.mjs sponsor owner/name --dry-run
node bin/swarm.mjs sponsor owner/name --dry-run --json
node bin/swarm.mjs sponsor owner/name
```

The first two commands only read GitHub. The last command repeats discovery and saves or
refreshes a signed local snapshot in `$SWARM_HOME/sponsored/<repository-id>/project.json`.
It uses your Swarm signing key and creates a local identity if you have none. The connector
tool `swarm_sponsor` takes `{"repo":"owner/name"}` for a preview. Set `"dry_run":false`
to save it. Use `swarm tasks --repo owner/name` for repositories with native Swarm tasks.

Review the policy file names, issue authors, titles and proposed checks. Discovery looks at up
to 500 open issues, newest first, stopping after the page containing the twentieth eligible
issue. The output identifies partial scans. It skips assignments, linked pull requests and
incomplete issue data. Missing or truncated repository data stops discovery. The policy scan
is a heuristic and can miss restrictions. Read upstream's current contribution rules yourself.

**A snapshot spends no quota.** It grants no file access, never runs tests, and cannot start
a worker or publish a pull request. To verify one contribution locally, approve a separate
[work plan](SPONSOR-WORK.md#try-one-issue). The shared workflow below describes the next stages.

## Two cases

| Decision | Owner sponsors their repository | Third party sponsors someone else's repository |
| --- | --- | --- |
| Who sets scope? | The owner can add labels, select issues and set stricter rules. | The sponsor can narrow the pool of existing issues. Only upstream can grant permission to contribute. |
| Where does work live? | The owner can push a branch and host coordination in a repository they control. Volunteers without push access use forks. | Claims and reviews stay in the coordination repository. A publishing volunteer offers the change from their fork. |
| Who decides the outcome? | The owner can review and merge under their branch rules. | The volunteer can offer a pull request. Upstream alone decides whether to review, change, close or merge it. |

Resolve the public repository's GitHub ID, permissions, default branch and head commit on each
refresh. Require verified administration rights and an explicit owner choice for owner mode.
Write access alone confers no authority to change policy. Stop on an ownership transfer, loss of
permission, archival or change of visibility. If maintainers already publish Swarm tasks, use that
project's normal path and rules. Never use sponsorship to bypass them.

## Where tasks come from

`swarm sponsor owner/repo --dry-run` and the dry run of `swarm_sponsor` read GitHub and show
the proposed tasks, checks, policy evidence and reasons for exclusions. Neither writes files,
creates a fork, posts to GitHub or starts an agent. Without dry run, save a local **overlay** at
`$SWARM_HOME/sponsored/<repository-id>/project.json` (normally under `~/.swarm/sponsored/`).
Print the same preview. Sharing is a separate, explicit action.

1. Page through open issues. Exclude REST entries with `pull_request`, any `assignee` or
   nonempty `assignees`. Match at least one label from `good first issue` or `help wanted` by
   default. Owners can designate another label. Third parties must respect any restrictions on
   who may take a labelled issue.
2. Look up linked open pull requests, including drafts, and populate `linkedPullRequests` before
   filtering. An absent REST field proves nothing. Skip unknowns and issues with an open pull
   request. Recheck eligibility before claiming and before submission.
3. `tasksFromIssues` takes up to 20 eligible issues by default, in input order. Issue 42 becomes
   `issue-42`, with its title trimmed to 120 characters, issue number, GitHub URL, size `M` and
   status `ready`. Ready describes discovery only. Swarm may draft a summary for a person to
   review. It may neither invent assignments nor file new upstream issues.

`sponsorProject` returns the project ID, repository, name, `sponsored: true`, checks, tasks and
`limits.maxOpenPulls`. Put the target ID, pinned base, sponsor identity, policy evidence and
approved path restrictions alongside it in a signed snapshot. For shared work, publish reviewed
snapshots under `.swarm/sponsored/<repository-id>/` in the designated coordination repository.
Pin the snapshot commit in the volunteer's selection. A change of scope requires fresh approval.

A signature identifies the sponsor. It grants no execution privileges. Treat issue text,
repository files and overlay data as untrusted. Show the issue's authorship.
Use a human-approved description and narrow file list for the agent. Never interpolate issue
text into commands or tell the agent an arbitrary reporter is a maintainer. Validate IDs, paths and
GitHub URLs before use. Keep the normal file and line limits and protected paths from
`src/project.mjs`. Also protect all of `.swarm/**`, policy files, licences and dependency manifests
and lockfiles by default.

## Verifying

Both cases use the same checks. Read files at the pinned base. The pure `detectVerify(files)`
returns named steps for **every** matching ecosystem, in this order.

| Evidence | Command | What the sandbox needs |
| --- | --- | --- |
| A real `scripts.test` in `package.json`, excluding npm's “no test specified” placeholder | `npm test` | Node, npm and the locked dependencies |
| `pyproject.toml`, `setup.cfg` or `pytest.ini` plus a test file under `tests/` or named `test_*.py` | `python -m pytest` | Python, pytest and the project's test dependencies |
| `Cargo.toml` | `cargo test` | Rust, Cargo and vendored or cached crates |
| `go.mod` | `go test ./...` | Go and vendored or cached modules |

Compare the list with the repository's CI workflow. Use it to spot missing checks, tool versions
and services. Never execute downloaded workflow steps or accept shell strings from the overlay.
With no checks, return an empty list and have `sponsorProject` stop with `No checks:` and a reason.
Owners can add a supported test entry point. Third parties must wait until Swarm can run the
project's tests. Block work if mandatory checks cannot be reproduced.

Use `runVerify` and `src/sandbox.mjs` with networking disabled, a disposable checkout, temporary
home and no credentials. Use Linux bubblewrap, macOS Seatbelt (allows loopback) or a locally
available, digest-pinned Docker image approved by the volunteer. Prepare dependencies offline
beforehand. Keep the agent on confined file tools. Run repository code only in the sandbox.
Give verification a clean export without Git metadata or signing keys, so test code cannot
rewrite the commit being signed. Never run setup scripts on the host. Refuse `none`,
`--unsafe-no-sandbox` and `cloud-vm` with its broader network policy.
Check the untouched base before spending quota and
repeat on the exact proposed tree. Missing tools, timeouts and failures block submission. Report
the failed step and release the claim.

## Consent and etiquette

Read CONTRIBUTING files in the root, `docs/` and `.github/`, the README, AI contribution
policies, issue instructions and repository topics. Follow referenced contribution rules during
human review. A `.swarm-optout` file, even empty, the `no-swarm` topic or a ban on AI-generated
contributions wins over any permission. The pure `consent(files, { topics })` returns
`{ ok, reason }` and `sponsorProject` refuses with `No consent:` on a denial. Incomplete reads
pause the process. Refresh before claims, between attempts and again immediately before opening
a pull request. On discovering a later opt-out, stop active runs, cancel queued jobs, invalidate
approvals and suppress the listing. The publisher closes their open Swarm requests and records
the withdrawal. If closure fails, alert the publisher and keep new submissions blocked.

Silence can pass the automated scan. **Publication requires affirmative permission.** Record
the owner's authorization or, for a third party, a policy explicitly welcoming this kind of AI
contribution or a maintainer's permission for the issue. Save the source, scope and date.
If policy is silent or ambiguous, keep any permitted exploration local. Never ask for permission
by automatically posting comments. Respect assignment requirements, templates, licences,
sign-offs and contributor agreements. A human must resolve any obligations before proceeding.

Cap open Swarm pull requests at **two per target repository** across sponsors, including drafts.
Honour stricter upstream limits. Use one designated coordination repository per target ID, pinned
in a reviewed registry entry. Sponsors share a designated publishing volunteer who controls
their own fork and runs the CLI with their own credentials. Restrict writes to the publication
log to that role. Keep signed claims and review discussions on the coordinator. Never post
task-log issues or progress comments upstream.

Before sending, the publisher reads every page of upstream pull requests and reconciles open
Swarm submissions with the coordination log. Count each open request or outstanding reservation
once. Reject a duplicate issue or a full target. Reserve the issue and slot together by updating
one Git ref with an expected old SHA, as in `src/board/git.mjs`. On conflict, refresh and retry
the decision. On incomplete data, stop. On an uncertain create response, hold the slot and look
up the exact fork and head. Never blindly repeat a create request. Release a slot only after
confirming no request was created or the request closed. GitHub cannot atomically check policy
and create a pull request. Reconcile immediately after creation and withdraw on a conflict.

Show the contributor and publisher the destination, diff, branch and rendered body for explicit
approval. Repeat approval if anything changes. Use this disclosure template for every pull
request, adapting it to upstream guidelines.

> An AI agent (Claude Code, `{model}`) wrote this change through Swarm. Sponsored by
> `{sponsor}`. Reviewed and submitted by `{human}`. Related issue `{issue URL}`.
> Swarm ran `{checks}` successfully on `{work SHA}` against `{base SHA}`.

Link the issue and fill in identities, commands and results from the approved evidence.
Include a stable Swarm marker for reconciliation. Escape user content, avoid unsolicited
mentions and omit private prompts, logs and credentials.

## Review and merge

Give `workOn` a board that claims, reports progress and stages submissions on the sponsor side.
A failed submission must stay there. Never route it through the ordinary upstream outbox or
maintenance pass. Keep the two-commit work and receipt branch for review. Bind the signed
receipt to the repository ID, issue, overlay revision and policy digest in a signed record.
Reviewers fetch that pinned snapshot independently and recompute the allowed checks and paths
from the base. Pass the trusted project to `checkSubmission` in `src/receipt.mjs`.

Apply `src/review.mjs` and `requiredQuorum` in `src/quorum.mjs`. Independent reviewers verify the
signature and diff, rerun checks and review the solution. Require at least one distinct approving
key and the highest applicable path quorum. Exclude self-approval. Rejections return for revision.
A new base, work commit or policy invalidates approvals.

After quorum and human approval, push only the verified **work commit** to the approved branch,
normally in the publishing volunteer's fork. Check its SHA before opening the pull request.
Keep receipts and reviews off the upstream branch. Owners can merge once upstream requirements
pass. Third parties can promise reproducible evidence and a contact for revisions. They cannot promise
acceptance, a timetable or a merge. Record upstream merge as completion in the overlay ledger.
Retire a declined proposal without automatically reopening it.

## Paying for it

Either sponsor can select the sponsored project in `swarm choose` and donate their own spare
quota with `swarm run`. Keep pacing and the default 20% reserve. For immediate work, show a scoped
command such as `swarm boost --repo owner/repo --project <id> --usd 10`. Explain that a boost
uses the operator's plan now, bypasses the reserve and measures API-equivalent usage on a runner
that reports cost. Preserve provider limits, per-attempt budgets and explicit opt-in for
`--unlimited`. A sponsor never gains access to another person's plan or keys.

Keep reviewed sponsored entries distinct from maintainer opt-ins in `src/registry.json`.
The briefing and connector show the sponsor, owner or third-party status, issue, checks, consent
state, open slots and expected spend before selection. No automatic enrolment. Volunteers can
remove the selection or stop a run. Spending more never buys publication or review priority.

## Plan

1. **`core/sponsor-any-repo`** — implement the four pure functions in `src/sponsor.mjs`, the
   preview and overlay commands in `src/cli.mjs` and `src/mcp.mjs`, and explicit selection in
   `src/briefing.mjs` and `src/pick.mjs`. Exercise one issue end to end via a scoped board adapter
   passed to the existing worker. Test an approved fork pull request, disclosure and cap with
   a simulated GitHub API. Test refusal and dry runs in `test/sponsor.test.mjs`. Add “How to
   sponsor a repository” to `docs/SPONSOR.md`. Keep publication disabled wherever a gate
   cannot be met.
2. Extract the shared snapshot loader and validate its base, signature and restrictions in
   `src/project.mjs` and `src/open.mjs`. Test tampered overlays in `test/sponsor-overlay.test.mjs`.
3. Isolate sponsor board routing and retries in `src/board/sponsor.mjs`, `src/worker.mjs` and
   `src/outbox.mjs`. Race two sponsors and simulate a lost response in `test/sponsor-board.test.mjs`.
4. Run both baseline and candidate checks on clean exports in `src/verify.mjs` and
   `src/sandbox.mjs`. Test isolated Git metadata and missing tooling in `test/sandbox.test.mjs`.
5. Automate independent review against pinned snapshots in `src/receipt.mjs` and
   `src/review.mjs`. Test stale approvals and receipt-free upstream branches in
   `test/sponsor-review.test.mjs`.
6. Enable reviewed shared listings in `src/registry.json`, `src/briefing.mjs` and `src/mcp.mjs`.
   Test opt-in, removal and revocation in `test/sponsor-briefing.test.mjs`.

### Release criteria

Start with fixtures. In 100 simulated races with ten concurrent workers per target, require zero
duplicate submissions and at most two open requests, including after restarts and lost API responses.
Require zero upstream writes during discovery or without permission. After revocation,
allow only withdrawal of existing requests.

Pilot on one owner-controlled repository before enabling third-party publication. Audit five
approved changes for reproducible checks, complete disclosures, matching SHAs and signed approvals.
Test revocation with a queued job and an open request. Expand only if all five audits pass and
revocation blocks the next send and withdraws the open request. A missed denial, duplicate or
cap breach suspends publication. Leave discovery available while the coordinator reconciles the
log and a human reviews the incident.
