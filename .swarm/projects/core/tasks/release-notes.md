---
title: Write release notes with credits when a version ships
outcome: A shipped version gets notes that say what it gives users, how early it came and who built it
feature: "Ship day"
status: blocked
size: M
paths: ["src/release.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/release-notes.test.mjs"]
---

Blocked until `core/version-promise` is merged: it reads the `promise` that task adds.
## Goal

When a version completes, its card turns grey and says "Shipped". There are no notes, no
credits and no record of how early it came. On Dec 12, 2026 five `core` versions shipped this
way and nobody noticed. Build the notes from what the repository already knows: the version's
benefit, each task's outcome and the merged receipts. A maintainer's workflow will publish them
as a GitHub release; this task only builds the text. See `docs/RELEASES.md`, step 4.

## Acceptance

- New module `src/release.mjs` exporting
  `releaseNotes({ milestone, tasks, receipts, promise = null, shippedAt })`, returning Markdown.
  `milestone` is `{ id, title, benefit, stage?, demo? }`; `tasks` are the version's tasks in
  order (`{ ref, title, outcome? }`); `receipts` are merged receipts (`project`, `task`, `ts`,
  `usage`, `signer.handle`); `promise` is `{ openedAt, promiseAt }` or `null`.
  - First line `# <title>`, then a blank line and the `benefit`.
  - With `stage`, a line `Stage: <stage>`. With `demo`, a line `Try it: <demo>`.
  - With `promise`: `Promised <Mon D>, shipped <Mon D>: <margin>.` using UTC days (`Dec 19`)
    and the margin `<n> days early`, `<n> days late` or `on time`: under 12 hours either way is
    on time, otherwise `n` is the hours divided by 24, rounded, at least 1, with `1 day` singular.
    Then `Open to ship: <h> hours.`, the hours from `openedAt` to `shippedAt`, rounded.
  - A `## What's in it` section with one bullet per task: its `outcome`, or its `title` when it
    has none.
  - A `## Built by` section with one bullet per person: `<handle> (<n> task|tasks)`. Only the
    earliest receipt of each of the version's tasks counts. Sorted by task count, most first,
    then by handle. A handle is text the contributor chose, not a verified GitHub login, so it
    is never prefixed with `@` (that would notify whoever owns that login) and it is cleaned
    first: every character other than ASCII letters, digits, `-`, `_` and `.` is removed, the
    result is cut to 39 characters, and an empty result becomes `anon`.
  - A last line `<n> tasks · <tokens> tokens · $<cost> of donated quota` (`1 task` in the
    singular), over those same
    receipts: tokens are input plus output, written `1.2M` from a million (one decimal), `113k`
    from a thousand (whole), and plain below that; cost has two decimals.
- `swarm release-notes <project> <milestone>` prints the notes for a version in the current
  checkout, the way `swarm ledger` finds receipts.
- Add unit tests under `test/`.
