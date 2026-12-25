---
title: Let a boost spend its last cents
outcome: A boost offers every whole cent that is left, including a last run of exactly $0.25
feature: Boost
size: S
paths: ["src/boost.mjs","test/boost-cents-left.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/boost-cents-left.test.mjs"]
---
## Goal

nextRunBudget in src/boost.mjs rounds what is left of a boost down to whole cents and promises to allow for floating-point noise. It allows for one subtraction only, but `swarm boost` adds up the cost of every run, and that sum drifts further. After six runs of $1.62 on a $10 boost it returns 0.27 although $0.28 is left. After 45 runs of $0.55 on a $25 boost exactly $0.25 is left, enough for one more run, but it returns null and the boost stops with "less than $0.25 of the boost is left". Make the result exact when `spentUsd` is such a running sum of whole-cent costs, for boosts up to $500 and hundreds of runs. Real fractions of a cent must still round down: with $4.7501 of $5 spent the result stays null, and with $0.123 of $1 spent it stays 0.87. Keep the per-run cap, the minimum and the unlimited case unchanged.

## Acceptance

- Pass the pinned boost-cents-left check and the existing test suite offline.
- Add regression coverage in test/boost-cents-left.test.mjs without changing verification rules.
