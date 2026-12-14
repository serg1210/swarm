---
title: Show how much sooner a boost could ship a release
outcome: A volunteer choosing a boost sees "$20 · likely about 2 days sooner" instead of a bare amount
feature: "Ship day"
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/boost.mjs", "src/offers.mjs", "src/briefing.mjs", "src/mcp.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/boost-effect.test.mjs"]
---
## Goal

The boost offer lists $5, $20 and $50 with no effect attached, so a volunteer cannot tell what
an amount buys. The ledger knows what a unit of work costs and the forecast knows how long the
rest will take. Put the two together and say how much sooner the current version is likely to
ship. A boost changes the forecast only by the work it buys; it never shortens a promise. See
`docs/RELEASES.md`, step 3.

## Acceptance

- New export `boostEffect({ tasks, history, now, usd, usdPerUnit })` in `src/boost.mjs`.
  `tasks`, `history` and `now` are what `forecast()` in `site/forecast.mjs` takes;
  `usdPerUnit` is the median cost of one size unit (S=1, M=2, L=3) from receipts.
  - It assumes the boost finishes `open` tasks right away, smallest first (ties keep their
    order), as long as the running cost `SIZE_WEIGHT[size] * usdPerUnit` stays within `usd`.
    Tasks in `working` or `review` are never removed.
  - It returns `{ beforeHours, afterHours, savedHours }`: `forecast().likely` before and after
    removing those tasks, and their difference. When the forecast before is `null`, all three
    are `null`. When every task is removed, `afterHours` is 0.
  - `usd` or `usdPerUnit` that is not a positive finite number buys nothing:
    `savedHours` is 0.
- `nextOffers` in `src/offers.mjs` accepts `boostEffects`, an object from amount to saved hours
  (`{ 5: 3, 20: 40 }`). Each amount choice with saved hours of at least 0.5 gets a `detail`:
  `likely about <h> hours sooner` under 36 hours (rounded, `1 hour` singular), otherwise
  `likely about <d> days sooner` (hours divided by 24, rounded, `1 day` singular). Choices
  without an effect keep their current shape.
- The callers of `nextOffers` (`src/briefing.mjs` and `src/mcp.mjs`) compute `boostEffects` for the offered amounts from the current version's open tasks
  and passes them on.
- Add unit tests under `test/`.
