---
title: Let a boost be any amount the volunteer picks, or no limit at all
outcome: Volunteers put exactly what they want on a project, from $1 to everything their plan allows
size: M
paths: ["src/boost.mjs", "src/cli.mjs", "src/mcp.mjs", "src/offers.mjs", "test/**", "plugin/skills/swarm/SKILL.md", "docs/**"]
verify: ["node --test .swarm/projects/core/tasks/boost-any-amount.test.mjs"]
---
## Goal

After a run, Swarm offers one boost: "Put $5 on Swarm core". The amount is fixed, and one boost
can never spend more than $50. A volunteer who wants to give $20, $120, or simply everything their
plan has left right now cannot say so.

Let the volunteer pick the amount, and add a boost with no dollar limit that keeps working until
the plan itself stops it.

## Acceptance

- `src/boost.mjs`:
  - `BOOST_MAX_USD` becomes 500. `parseBoostUsd` accepts any amount above zero up to it; above
    it, the `RangeError` message names the limit and suggests `--unlimited`.
  - New `parseBoostAmount({ usd, unlimited })` returning `{ unlimited: false, totalUsd }` for an
    amount, or `{ unlimited: true, totalUsd: Infinity }` when `unlimited` is `true` or `"true"`.
    Both together, or neither, throw a `RangeError` whose message mentions `--usd` and `--unlimited`.
  - `nextRunBudget(Infinity, spent, { perRunCap })` keeps returning `perRunCap`.
- `swarm boost --unlimited` (with the usual `--project`, `--milestone`, `--feature` or `--task`)
  runs tasks one after another with no dollar total. It stops when the scope has nothing open,
  when the plan is rate limited or its window is used up, after two runs in a row that did not get
  through, or when the job is stopped. The run limit of 20 does not apply to it. It says up front
  `Boost: no limit on <scope>. This spends your plan quota now, until your plan stops it.` and at
  the end `Boost: <spent> used, no limit, <n> submitted.` A bad amount or both flags are refused
  before anything is read or written, as today.
- The connector's `swarm_donate` takes `boost_usd` up to 500 and a new boolean `boost_unlimited`;
  giving both is an error.
- `nextOffers` no longer bakes in $5. Its boost offer is labelled `Boost <project>` and carries
  `choices`: at least $5, $20 and $50, and `No limit`, each with its own `swarm_donate` action
  (`boost_usd: <n>` or `boost_unlimited: true`, plus `repo` and `project`).
- `plugin/skills/swarm/SKILL.md`: when the volunteer picks a boost offer, ask a second question
  with the choices as options (they can still type their own amount), and confirm a "No limit"
  boost in the option text itself ("No limit: runs until your plan stops it"). Update the Boost
  section to the new limits.
- Update the existing tests in `test/boost.test.mjs` and `test/after-run-offers.test.mjs` to the
  new rules.
