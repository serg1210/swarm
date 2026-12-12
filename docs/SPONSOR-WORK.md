# Local work on a sponsored issue

## Decision

Give a volunteer a way to turn one discovered issue into a checked patch for review.
Keep the public repository read-only. A normal Swarm session can submit work and
queue retries through the outbox. This pilot has a separate local claim, a narrowly
scoped editing interface and a terminal local result. It shares discovery, signatures
and sandbox verification with the rest of Swarm. It has no board submission method,
remote write credential, registry entry or automatic scheduler.

## Approval and scope

A volunteer reads the repository rules and saves a discovery snapshot. They supply a
local plan to the CLI with the GitHub repository name and numeric ID, full base commit,
issue number, description, exact text paths and approved local Docker image digest.
Only the CLI can start work. The connector can operate on the resulting session ID.
A task title or a repository document never defines the scope or supplies instructions.

Validate the snapshot with the volunteer's own key, compare it with fresh discovery
and pin its digest in the session. Check the current target, policy, issue eligibility,
authorship, checks and head again during work. A transfer, changed scope, new opt-out,
assignment, linked pull request, bad signature or incomplete read halts the operation.
Give the agent only the volunteer's instructions, check names and approved files. Limit
the pilot to ten literal paths and 1,000 changed lines. Keep policy, metadata, dependency
and lock files off limits. Require a new plan for a broader change.

## Execution

1. Reserve one issue on this machine using exclusive file creation. A session has a
   random token and a 90-minute deadline. An expired session can be abandoned. A
   second worker must never replace a claim by guessing its issue number.
2. Fetch the pinned public commit without a checkout or credentials. Reject unsupported
   trees, links, submodules and oversized exports. Read ordinary Git blobs directly so
   checkout hooks, filters and archive substitutions cannot change the bytes.
3. Recompute the check list from the tree. Run each check in a clean disposable export
   with no Git metadata or credentials, no network and no image pulls. Start with
   Docker only. This costs a local image and excludes projects needing online setup.
   Run the untouched base first. A failure releases the claim before returning any
   files to the agent.
4. Take complete replacements or additions for approved text files. Build an immutable
   candidate tree in the private Git database. Test fresh exports of that tree. Edits
   made by a test cannot change the candidate, the next check or the patch.
5. Revalidate the approval and issue. Atomically save the patch and signed evidence
   together, including the two trees, plan, snapshot digest, checks and patch digest.
   On failure allow a bounded retry or explicit abandonment. Repeated completion must
   return the same result. No code path signs a native completion receipt.

## What this proves

Use disposable Git repositories and simulated GitHub responses to test the whole path,
including stale data, tampering, concurrent attempts, missing checks, failures and
recovery. Exercise container isolation when a local test image is available. Before
publication, the separate [sponsorship plan](SPONSOR.md) still requires independent
review, explicit upstream permission, shared reservations, withdrawal and a pilot.
Local claims cannot enforce a limit across machines.
