---
title: One model of all work in progress, shared by the page and the CLI
outcome: Every task, pull request, session and roadmap gap is one item with a state, so nothing in flight is invisible
feature: Observability
size: L
paths: ["src/status.mjs", "test/**", "docs/**"]
verify: ["node --test .swarm/projects/core/tasks/status-model.test.mjs"]
---
## Goal

The project page only knows about task files on `main`. Maintainer pull requests, task files queued
in open pull requests, agent sessions outside the queue and roadmap issues are invisible, so the
page cannot say what is being worked on, what waits for a person, what is left or what is missing.

Add one pure function that turns everything GitHub shows into a single list of work items. The page
(`core/status-view`), the CLI (`core/board-command`) and the live audit (`core/observability-audit`)
will all use it, so they can never disagree.

This is the first of eight observability tasks (feature "Observability"). It changes no page and no
command yet. `site/live.mjs` already shows some of this (`otherPulls`, `checkIns`, `workingNow`);
`buildStatus` is meant to replace those, and `core/status-view` removes them, so there is one model.

## Acceptance

New module `src/status.mjs` with no side effects and no network calls, exporting
`buildStatus({ now, claimTtlMinutes = 90, tasks, claims, pulls, issues, checkins })` returning
`{ items, summary, warnings }`. It never mutates its input, and the same input gives the same output.

Inputs are plain data the caller has already read and verified. A pull request titled `[swarm] <project>/<id>`
is taken as that task's submission, so callers must pass such titles only for verified Swarm submissions.

- `tasks`: `{ project, id, title, milestone?, state, mergedAt?, sourceIssue? }`, `state` one of
  `open`, `claimed`, `done`, `parked`.
- `claims`: `{ task: 'project/id', worker, agent, at, heartbeat?, step?, plan? }`.
- `pulls`: GitHub pull requests with `checks` (`success`, `failure`, `pending`), `review`
  (`approved`, `changes_requested`, `required`, `none`), `addedTaskFiles` (paths added) and `body`.
- `issues`: `{ number, title, kind, updated_at }`, `kind` one of `task-log`, `checkins`, `other`.
- `checkins`: `{ session, agent, project, phase, at, pr?, branch?, note? }`.

Every item has `kind`, `key`, `title`, `state`, `section`, `updatedAt` (ISO, the latest related
time, or `null` when the input has none, such as an open task; `null` sorts last) and `links: { issue?, pr? }`, plus `milestone`, `agent`, `worker`, `plan`, `step` and
`project` where they apply (`plan` is `null` when none was posted). Sections are `now`,
`waiting`, `left`, `missing`, `shipped` and `done`; items in `now`, `waiting` and `shipped` are
newest first.

When several task rows match, the first in this order wins: done, parked, in-review, working or
quiet, open.

| Kind and key | Rule | State, section |
| --- | --- | --- |
| `task`, `task:<project>/<id>` | open, or claim older than `claimTtlMinutes` | `open`, `left` |
| | claimed, heartbeat (or claim time) within 15 minutes | `working`, `now` |
| | claimed, last signal older than 15 minutes, claim still live | `quiet`, `now`, plus a `silent` warning |
| | an open `[swarm] <project>/<id>` pull request exists | `in-review`, `waiting` |
| | parked | `parked`, `waiting` |
| | done, merged in the last 24 hours / earlier | `merged`, `shipped` / `merged`, `done` |
| `change`, `pr:<n>` (open pull request that is not a Swarm submission) | draft | `working`, `now` |
| | failing checks | `checks-failing`, `waiting` |
| | review required, changes requested or none | `needs-approval`, `waiting` |
| | approved, checks green | `ready-to-merge`, `waiting` |
| | approved, checks still running | `checks-pending`, `waiting` |
| | merged in the last 24 hours (older, or closed unmerged: not listed) | `merged`, `shipped` |
| `queued-task`, `queued:<project>/<id>` | a `.swarm/projects/<project>/tasks/<id>.md` added in an open pull request, for a task not yet on `main` | `queued`, `left` |
| `gap`, `issue:<n>` | an open issue of kind `other` that no task names as `sourceIssue` and no open pull request closes (`Closes`, `Fixes` or `Resolves #n`) | `missing`, `missing` |
| `session`, `session:<id>` | latest check-in per session, not `stopped`, within 15 minutes | `active`, `now` |
| | otherwise | `stopped`, `done` |

- A task links to its task-log issue (title `[swarm] <project>/<id>: …`) and to its open submission.
- A pull request with an active session names that session's `agent`, and its `note` as `plan`.
- `summary`: `openPulls` (every open pull request, Swarm submissions included), `openTasks`, `queued`, `inProgress`, `waiting`, `missing`, `shipped24h`
  (the others each matching the items) and `generatedAt` (ISO of `now`).
- `warnings`: `{ code, key, message }`.
- `docs/` gets a short page describing the item kinds and states.
