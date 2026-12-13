---
title: Estimate how much AI quota a release needs
outcome: Every version can say how much leftover quota it needs, even before it has any merges
feature: "Promises"
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/effort.mjs", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/token-effort.test.mjs"]
---
## Goal

Receipts record the tokens every task used, and nothing reads them to estimate the next task.
Turn them into a median per task size, an effort per version and a time from the project's
donated tokens per day. A version with no merge history can then still get a promise date.
See `docs/RELEASES.md`, "Build projects and quest projects".

## Acceptance

New module `src/effort.mjs`, no imports outside `node:` built-ins, exporting:

- `DEFAULT_TOKENS`, a frozen object `{ S: 113000, M: 512000, L: 1380000 }`: the medians from
  this repository's receipts on Dec 12, 2026, used when a size has no samples.
- `receiptSamples(receipts, sizeOf)`: one `{ size, tokens, ts }` per receipt, where `tokens`
  is `usage.inputTokens + usage.outputTokens` and `ts` is the receipt's `ts`. `sizeOf(ref)` gets
  `<project>/<task>` and returns `S`, `M`, `L` or anything else; anything else becomes `M`.
  Receipts with no `usage`, or with zero or non-finite tokens, are left out.
- `tokensBySize(samples)`: `{ S, M, L }`, the median `tokens` of the samples of each size,
  rounded to a whole number (with an even count, the mean of the middle two). A size with no
  samples takes its `DEFAULT_TOKENS` value. Samples with an unknown size or with tokens that are
  not positive finite numbers are ignored.
- `versionEffort(tasks, bySize)`: the sum of `bySize[size]` over `tasks` (`{ size, state }`)
  whose state is not `done`. An unknown size counts as `M`.
- `dailyTokens(samples, { now = new Date(), days = 14 } = {})`: total `tokens` of samples whose
  `ts` is after `now - days` and not after `now`, divided by `days`.
- `effortHours(tokens, tokensPerDay)`: `tokens / tokensPerDay * 24 * 1.5`, the 1.5 being a
  safety factor; `0` when `tokens` is 0; `null` when `tokensPerDay` is not a positive finite
  number.

Add unit tests under `test/`.
