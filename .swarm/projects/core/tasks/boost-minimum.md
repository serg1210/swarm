---
title: Refuse a boost amount too small to start a single run
outcome: A boost the volunteer asks for either runs or says why it cannot
feature: First contribution
size: S
paths: ["src/boost.mjs","test/boost-minimum.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/boost-minimum.test.mjs"]
---
## Goal

parseBoostUsd accepts any positive number, but nextRunBudget never starts a run below $0.25. So `swarm boost --usd 0.1` announces "up to $0.10", spends nothing and ends without saying why. It also reads `--usd 0x10` as $16 and `--usd 1e2` as $100. Reject amounts below $0.25 with a RangeError that names --usd and the $0.25 minimum. Accept only digits, optionally followed by a decimal point and more digits (so not `.5`, `5.`, `+5` or padded text). Keep the $500 cap, its message and numeric input.

## Acceptance

- Pass the pinned boost-minimum check and the existing test suite offline.
- Add regression coverage in test/boost-minimum.test.mjs without changing verification rules.
