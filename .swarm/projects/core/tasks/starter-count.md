---
title: Measure the shortage of claimable starter tasks across repositories
outcome: Maintainers can see how many more small tasks are needed before inviting volunteers
feature: Available work
status: ready
size: S
paths: ["src/starter-count.mjs", "test/starter-count.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/starter-count.test.mjs"]
---
## Goal

Implement the following interface in `src/starter-count.mjs` for the available work flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export starterCount(rows, target=20) for normalized rows {repo,ref,state,size,claimable}. Count distinct case-insensitive repository plus exact task ref pairs with open state, S size and claimable true. Rows come from the live board after eligibility checks. Ignore malformed targets, drafts, claimed, unpublished and unavailable work.
- Return {count,shortage,repositories}. Cap shortage at zero. Count a repository only if at least one of its tasks qualifies. Do not reserve or assign anything.
- Add regression coverage in `test/starter-count.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
