---
title: Reject unbacked numbers whatever they count
outcome: Copy cannot ship a figure such as "340 pull requests" or "10 times faster" unless facts.json backs it
feature: Copy checks
size: M
paths: ["gtm/checks/lib.mjs","gtm/test/copy-number-units.test.mjs"]
verify: ["node --test .swarm/projects/gtm/tasks/copy-number-units.test.mjs"]
---
## Goal

`checkClaims` in gtm/checks/lib.mjs should report every figure that gtm/facts.json does not back, but its `NUMBER` pattern knows only a dozen units. Today "Trusted by 4,000 developers." is reported, while "Trusted by 4,000 engineers.", "Merged 340 pull requests from 58 workers.", "It is 10 times faster." and "Donated $3 million." all pass. It also reports things that are not figures: the list item "1. Volunteers choose a project." fails as "1. Volunteers".

Report a figure written in digits when it is followed by any unit below, joined by a space or a hyphen ("20-minute setup"), singular or plural, in any letter case. Keep every form that is recognised today.

- People and groups: engineer, contributor, maintainer, worker, company, team, customer.
- Work: pull request, PR, commit, review, token, download, agent.
- Time: second, month, year.
- Amount: hundred, thousand, million, billion, percent, times, `×`. An amount in `€` or `£` counts like one in `$`, and a scale word belongs to the amount, so "$3 million" is not "$3".

A figure is backed when it is in the `numbers` list of facts.json, or when the same figure with the same unit appears in a `claim` there. That is why "5-hour windows" stays valid. A hyphen or a space, and a singular or plural unit, make no difference ("90-minute" is backed by "90 minutes"), and "20 percent" is the same as "20%".

The number of a list item, or a number that ends a sentence ("needs Node 20. Workers sign it."), is not a figure counting the next word. Leave facts.json, the assets, the wording of the messages, the forbidden-phrase rule and the other checks unchanged. Every asset in gtm/assets must still pass.

## Acceptance

- Pass the pinned copy-number-units check, `node --test gtm/test/*.test.mjs` and `node gtm/verify.mjs` offline.
- Add regression coverage in gtm/test/copy-number-units.test.mjs without changing existing tests.
