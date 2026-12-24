---
title: Refuse boost amounts with fractions of a cent
outcome: swarm boost --usd 20.999 is refused instead of promising $21.00 and spending $20.99
feature: First contribution
size: S
paths: ["src/boost.mjs","test/boost-usd-cents.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/boost-usd-cents.test.mjs"]
---
## Goal

`parseBoostUsd` in src/boost.mjs accepts any number of decimal places. `swarm boost --usd 20.999` (or `boost_usd: 20.999` from the connector) prints "Boost: up to $21.00", but run budgets are split in whole cents, so the boost ends at "$20.99 of $21.00 used". Refuse amounts with more than two decimal places, as text or as a number, with a RangeError that says to use dollars and cents. Keep accepting whole dollars and one or two decimals ("5", "12.5", "0.25", 20.99), and keep the existing minimum, maximum and malformed-input errors. An amount below the $0.25 minimum, such as "0.249", must still get the minimum error that test/boost-minimum.test.mjs pins.

## Acceptance

- Pass the pinned boost-usd-cents check and the existing test suite offline.
- Add regression coverage in test/boost-usd-cents.test.mjs without changing verification rules.
