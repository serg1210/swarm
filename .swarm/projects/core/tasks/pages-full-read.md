---
title: Build the page from all of GitHub, not just task files
outcome: The page data holds every pull request, issue, session and queued task, and is never more than 10 minutes old
feature: Observability
size: M
status: draft
paths: ["scripts/pages-activity.mjs", "src/status-source.mjs", "src/cli.mjs", "docs/**", "test/**"]
---
## Status

Draft. `core/status-model` is merged. Held for an owner decision the protected test would have to pin: which GitHub reads a 10-minute build may spend (checks, reviews and added files cost requests per pull request) and how signed claims are verified here.
It edits `src/cli.mjs` and `scripts/pages-activity.mjs`, which are in the stricter review tier: the submission needs two approvals.

## Goal

The page build reads task files and some comments. Make it read everything `buildStatus` needs and
publish the result.

## Acceptance

- New module `src/status-source.mjs`: `readStatusInput(request, { repo, now })` reads open and recently
  closed pull requests with combined check state, review decision and added task files; open issues
  marked `task-log`, `checkins` or `other`; signed claims with plan and heartbeat; and #120 check-ins.
  It returns the input `buildStatus` takes. Requests are paged and limited; a failed section is
  reported as unknown, never as empty.
- `scripts/pages-activity.mjs` runs it and adds `status` (the `buildStatus` result) to `data.json`.
- `docs/` gives the two workflow changes a maintainer makes: a 10-minute `schedule` on the pages
  workflow, and a step that opens or updates one issue "Project page is stale" when a deploy fails and
  closes it on the next success. (Agents cannot change workflows.)
