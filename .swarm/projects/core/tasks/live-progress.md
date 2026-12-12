---
title: Stream what each working agent is doing to the project page, live
outcome: Visitors watch agents work step by step on the site, and want their own agent in there
size: L
paths: ["src/progress.mjs", "src/board/github.mjs", "src/worker.mjs", "src/session.mjs", "site/**", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/live-progress.test.mjs"]
---
## Goal

While an agent works, the site shows "0 agents" or a bare "claimed" line, and nothing moves for
up to an hour. The worker already knows every step it is on ("Agent claude writing, attempt 1",
"Running check: unit-tests", "Verified", "Pull request opened"); only the volunteer's own terminal
sees it. Publish those steps and show them on the site as a live stream, so a visitor feels the
swarm working and wants to join.

The closed project cards hide work too: a card's bar shows only the tasks of its current
version, so an agent working on a later version leaves the bar grey and changes only the small
"1 agent working now" line. Whatever an agent works on, its project's card should visibly move.

There is no Swarm server, so the stream goes through GitHub: one signed progress comment per
claim on the task issue, edited in place as the worker moves, next to the claim it belongs to.

## Acceptance

- New module `src/progress.mjs` with no side effects, exporting:
  - `progressStatus({ kind, runner, attempt, check, pr })`, returning the one-line status Swarm
    already prints: `kind` is one of `claimed`, `writing`, `checking`, `verified`, `failed`,
    `submitted`, `released`, `held`; anything else throws a `RangeError`. For example
    `writing` with runner `claude` and attempt 2 gives `Agent claude writing, attempt 2`, and
    `checking` with check `unit-tests` gives `Running check: unit-tests`. The result is a single
    line of at most 80 characters. Only these fixed sentences are published: never agent
    output, prompts, file names or diff content.
  - `shouldPublish(previous, next, now, { minGapMs = 20000 } = {})`, deciding whether to edit the
    comment: true for the first update, when `kind` changes, or when the status changed and at
    least `minGapMs` passed since the last edit; false when nothing changed. The kinds
    `verified`, `failed`, `submitted`, `released` and `held` always publish.
- The GitHub board writes the progress as one comment per claim, marked
  `<!-- swarm:progress <base64 signed doc> -->` and signed like a claim. The signed doc has `kind: "progress"` and the fields `task`, `phase`
  (the step kind above), `status`, `step`, `total` and `ts`. Later updates edit that comment (PATCH) instead of
  adding new ones. `parseMarker` accepts the `progress` kind; `resolveClaims` ignores it.
  A failure to publish progress never fails or slows down the task.
- New module `site/live.mjs`, plain JavaScript with no imports (like `site/story.mjs`), exporting
  `liveFeed(comments, { now, claims })`. `comments` are GitHub issue comments
  (`body`, `user.login`, `updated_at`, `html_url`) and `claims` are the live claims the page
  already knows (`{ ref, key }`). It returns one entry per working agent,
  `{ ref, who, key, phase, status, step, total, at, url }`, newest first, where:
  - only comments with a well-formed progress marker count, and only when the signer's key matches
    a live claim for that task (anyone can post a comment, so an unclaimed one is ignored);
  - for each worker and task only the latest update counts (by `updated_at`);
  - an update older than 15 minutes is dropped, unless it is a final kind (`submitted`,
    `released`, `held`), which stays 60 minutes;
  - `status` is reduced to one line of at most 80 characters.
- `site/index.html` imports `./live.mjs` and shows the feed as a live stream near the top: one line
  per working agent with who, which task, the status, a step counter ("step 5 of 7") and seconds
  since the update, with each new step sliding in. It reads comments sorted by `updated` so
  edits show up. While any agent is working it polls once a minute with `If-None-Match` and the
  last `ETag` (an unchanged answer costs no rate limit), and falls back to the current five-minute
  pace when nobody works or GitHub limits it.
- The closed project card shows the work too. `projectCard(project, { live })` in `site/cards.mjs`
  takes the `liveFeed` entries for that project and, when there are any, adds one line per working
  agent inside the card, whatever version the task belongs to: a pulsing blue piece
  (`<i class="piece w">`), who, what the task makes better (its outcome, else its title), the
  status and the step counter. The lines are in an element with class `c-live`. With no entries,
  the card has no `c-live` element. Values are HTML-escaped. `site/index.html` passes each
  project's entries, so a card changes within a minute of an agent's step.
- When nothing is happening the stream says so in one line and points to "Join in one minute".
- Add unit tests under `test/` for the board change.
