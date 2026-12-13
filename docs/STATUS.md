# Status

Status is one list of everything in flight: tasks, pull requests, task files waiting in pull
requests, roadmap issues with no task, and agent sessions. `buildStatus` in `src/status.mjs` builds
it from data the caller has already read from GitHub. It reads nothing itself, so the project page,
the CLI and the live audit can share it and never disagree.

Each item has a `kind`, a `key`, a `title`, a `state`, a `section`, `updatedAt` (the latest related
time, or `null` when there is none) and `links` to its issue and pull request. Tasks, pull requests
and sessions also carry who is working (`agent`, `worker`), what they plan (`plan`, `null` when
nothing was posted) and where they are (`step`).

## Sections

- **now**: someone is working on it.
- **waiting**: it waits for a person: a review, an approval, a merge or a decision.
- **left**: nobody has started it.
- **missing**: on the roadmap, but no task or pull request covers it.
- **shipped**: merged in the last 24 hours.
- **done**: merged earlier, or a session that has ended.

Items in each section are newest first; items with no time come last.

## Kinds and states

| Kind | Key | State | Section | When |
| --- | --- | --- | --- | --- |
| `task` | `task:<project>/<id>` | `open` | left | Open, or its claim ran out (`claimTtlMinutes`, 90 by default) |
| | | `working` | now | Claimed, with a heartbeat in the last 15 minutes |
| | | `quiet` | now | Claimed, but silent for 15 minutes or more; also a `silent` warning |
| | | `in-review` | waiting | Its `[swarm] <project>/<id>` pull request is open |
| | | `parked` | waiting | Parked after too many rejections |
| | | `merged` | shipped or done | Merged, in the last 24 hours or earlier |
| `change` | `pr:<n>` | `working` | now | A draft pull request that is not a Swarm submission |
| | | `checks-failing` | waiting | Its checks fail |
| | | `needs-approval` | waiting | It needs a review or changes were requested |
| | | `checks-pending` | waiting | Approved, checks still running |
| | | `ready-to-merge` | waiting | Approved, checks green |
| | | `merged` | shipped | Merged in the last 24 hours |
| `queued-task` | `queued:<project>/<id>` | `queued` | left | A task file added in an open pull request, not yet on `main` |
| `gap` | `issue:<n>` | `missing` | missing | An open roadmap issue no task names and no open pull request closes |
| `session` | `session:<id>` | `active` | now | Its latest check-in is not `stopped` and is under 15 minutes old |
| | | `stopped` | done | Otherwise |

When one task appears more than once, the first state in this order wins: merged, parked,
in-review, working or quiet, open. Pull requests merged more than a day ago, or closed without
merging, are not listed. A pull request with an active session names that session's agent, and its
note as the plan.

## Summary and warnings

`summary` counts `openPulls` (every open pull request, Swarm submissions included), `openTasks`,
`queued`, `inProgress` (now), `waiting`, `missing` and `shipped24h`, and gives `generatedAt`.
`warnings` lists `{ code, key, message }`; today the only code is `silent`.
