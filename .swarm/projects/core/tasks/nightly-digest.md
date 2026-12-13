---
title: Write one digest a day of what merged, which version moved and who did it
outcome: Anyone can read in one place what the swarm shipped in the last 24 hours and who built it
feature: "Ship day"
size: M
paths: ["src/digest.mjs", "src/cli.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/nightly-digest.test.mjs"]
---
## Goal

Merges are counted the moment they land, but nothing sums up a day. A daily digest is the
heartbeat under the versions: no version number, just what landed, which versions moved and
who did the work. It gives a volunteer a reason to look in even on a day their own run did
nothing. See `docs/RELEASES.md`, "Three layers".

## Acceptance

- New module `src/digest.mjs` exporting `dailyDigest({ receipts, projects, now = new Date() })`,
  returning Markdown.
  - `receipts` are merged receipts (`project`, `task`, `ts`, `signer.handle`). Each task counts
    once, by its earliest receipt overall, and only when that receipt's `ts` is after
    `now - 24 hours` and not after `now`. Pace (`docs/PACE.md`, `site/pace.mjs`) counts merges
    from the same history entries through `completions`; the digest maps each receipt's `ts`
    to `mergedAt` and uses `completions` too, so its count matches pace's 24-hour count on the
    same history. A task first merged before the window does not count
    again today.
  - `projects` are `{ id, name, tasks: [{ id, title }], milestones?: [{ id, title, tasks: [id] }] }`.
  - The first line is `# Swarm, <YYYY-MM-DD of now in UTC>: <n> task|tasks merged`, or
    `# Swarm, <date>: no merges in the last 24 hours` when nothing counts, in which case nothing
    else follows.
  - For each project with merges, in the order given: `## <name>`, then one bullet per merged
    task, oldest first: `- <task title> (<handle>)`. A task missing from `tasks` shows its id.
    A handle is text the contributor chose, so it is never prefixed with `@` and is cleaned
    first: every character other than ASCII letters, digits, `-`, `_` and `.` is removed, the
    result is cut to 39 characters, and an empty result becomes `anon`.
  - Under the bullets, for each milestone that gained merges, in the order listed:
    `<milestone title>: <n> task|tasks today`.
- `swarm digest [--out <file>]` prints (or writes) the digest for the current checkout.
- Add unit tests under `test/`.
