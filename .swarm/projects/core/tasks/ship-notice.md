---
title: Tell each contributor when a version they built ships
outcome: A volunteer hears "your task shipped in v1.0, 3 days early" on their next run, with a line they can share
feature: "Ship day"
status: blocked
size: S
paths: ["src/ship-notice.mjs", "src/offers.mjs", "src/briefing.mjs", "src/cli.mjs", "src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/ship-notice.test.mjs"]
---

Blocked until `core/version-promise` is merged: it reads the `promise` that task adds.
## Goal

The steepest drop in open-source contributor retention comes in the first 30 days after a
first contribution. Today a volunteer whose task ships in a version never hears about it.
Tell them on their next run, by name and with the margin, and give them a line to share. See
`docs/RELEASES.md`, step 5.

## Acceptance

- New module `src/ship-notice.mjs` exporting
  `shipNotices({ me, milestones, receipts, since = null, site = SITE })`, where `SITE` comes from
  `src/offers.mjs`. `me` is this machine's worker id; `milestones` are
  `{ title, complete, shippedAt, promiseAt?, tasks: [{ ref, title }] }`; `receipts` carry
  `project`, `task` and `signer.id`. It returns one `{ version, text, share }` per complete
  milestone with a `shippedAt` after `since` (any time when `since` is `null`) for which `me`
  signed at least one receipt of its tasks, newest `shippedAt` first.
  - `text` for one task: `Your task <task title> shipped in <milestone title>, <margin>.` For
    several: `Your <n> tasks shipped in <milestone title>, <margin>.` Without `promiseAt` the
    `, <margin>` part is left out. The margin is from `shippedAt` to `promiseAt`:
    `<n> days early`, `<n> days late` or `on time`, where under 12 hours either way is on time,
    otherwise `n` is the hours divided by 24, rounded, at least 1, with `1 day` singular.
  - `share`: `I helped ship <milestone title> with my leftover Claude quota. Join me: <site>`.
- `nextOffers` in `src/offers.mjs` accepts `shipped` (default `[]`). When it has notices, the
  first offer is `{ kind: 'shipped', label: <text>, detail: <share>, copy: <share>, action: { copy: <share> } }`
  for the newest one, before every other offer, and the list keeps its limit of three offers
  plus the invite.
- The callers of `nextOffers` (`src/briefing.mjs` and `src/mcp.mjs`) pass notices for milestones shipped since the
  volunteer's previous run (stored next to the other local state under `~/.swarm`).
- Add unit tests under `test/`.
