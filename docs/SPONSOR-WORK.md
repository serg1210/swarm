# Local work on a sponsored issue

## Try one issue

This pilot runs from a Swarm source checkout. It needs Git, an authenticated GitHub
CLI, and a running local Docker daemon. Choose an image you trust that already has
the required tools and offline dependencies. Swarm never installs packages or pulls
images for you. Check that the image supports your user ID and a working directory
mounted at `/work`.

1. Read the upstream contribution rules and inspect the [preview](SPONSOR.md#how-to-sponsor-a-repository).
   Run `node bin/swarm.mjs sponsor owner/name --json` to save the snapshot.
2. Copy `repo`, `repositoryId`, `base` and an eligible issue number from the result.
   Write your own description and list only files the agent needs to see and edit.
   Get the local image ID with `docker image inspect --format '{{.Id}}' IMAGE`.
3. Save a local JSON plan outside the target repository. Replace every example value.

```json
{
  "repo": "example/widgets",
  "repositoryId": 42,
  "base": "0123456789abcdef0123456789abcdef01234567",
  "issue": 7,
  "description": "Return an empty list for an empty input and cover it with a regression test.",
  "paths": ["src/list.js", "test/list.test.js"],
  "image": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

Run `node bin/swarm.mjs sponsor-work start --plan plan.json` to authorize this work.
This reads GitHub, claims the issue locally, fetches the public base commit and
runs its checks in Docker. The JSON result includes a session ID and approved file
contents. A missing file has `null` content. No agent starts automatically.

Give the ID to a connected agent on the same machine. Ask it to call
`swarm_sponsor_work` with `{"action":"read","session":"SESSION_ID"}`, follow your
description, then call the same tool with `action` set to `finish` and a `changes`
array. Each element has a `path` and the full replacement text in `content`.
The host agent uses its own quota. A sponsored session never enters the normal
donation or boost queue.

For a manual run use the equivalent CLI commands. Save the same array in
`changes.json` and replace `SESSION_ID` with the returned value.

```sh
node bin/swarm.mjs sponsor-work read --session SESSION_ID
node bin/swarm.mjs sponsor-work finish --session SESSION_ID --changes changes.json
node bin/swarm.mjs sponsor-work patch --session SESSION_ID > review.patch
node bin/swarm.mjs sponsor-work patch --session SESSION_ID --json
```

The last two commands check the local signature and patch digest before returning
the patch or the complete signed record. Inspect the patch before applying it.
The record under `$SWARM_HOME/sponsored/<repository-id>/work/<session>/candidate.json`
describes the exact trees tested. It conveys no permission to publish.

Use `node bin/swarm.mjs sponsor-work abandon --session SESSION_ID` or the connector
action `abandon` to release unfinished work, even offline. Abandon and start over
if the session expires or the snapshot changes. A failed check leaves the original
files intact. Resubmit the complete changes on each retry. Three failed candidate
checks release the claim.

The pilot supports regular files in trees of up to 5,000 files and 32 MiB after
fetch. Each selected file must fit in 64 KiB of UTF-8 text. File deletion, renaming,
links, submodules, dependency changes and projects requiring network setup are
outside this pilot.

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
