---
title: Start a single contribution attempt from a deliberate click
outcome: One click hands the chosen task to an authorized runner and repeat clicks do not start extra jobs
feature: One-click contribution
status: ready
size: S
paths: ["site/join-launch.mjs", "test/join-launch.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/join-launch.test.mjs"]
---
## Goal

Implement the following interface in `site/join-launch.mjs` for the one-click contribution flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export makeLauncher(send) returning an async function accepting {repo,ref,runner,authorized}. Refuse missing consent with {state:"setup"} and do not send. Otherwise forward exactly {repo,ref,runner} to the injected adapter once per simultaneous identical selection. Deduplicate in-flight calls only.
- Return {state:"sent"} after a successful handoff and {state:"fallback"} on false or rejection. Clear pending state after failure so retry works. Never infer a claim from a handoff or launch automatically at page load.
- Add regression coverage in `test/join-launch.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
