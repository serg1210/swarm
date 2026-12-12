---
title: Check the repository exists and can accept public contributions
outcome: Get a useful explanation before proposing an unavailable, private or archived project
feature: Project submission
status: ready
size: S
paths: ["site/proposal-eligibility.mjs", "test/proposal-eligibility.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-eligibility.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-eligibility.mjs` for the project submission flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export eligibility(slug, response) for a GitHub repository lookup with {status, data}. Return one of eligible, unavailable, archived, moved, retry. Require a matching full_name ignoring case, positive integer id, private false and a non-archived, enabled public repository.
- Treat a rename as moved and require fresh confirmation. Do not disclose private details. Retry on timeout, rate limits and server failures. Handle a missing response.
- Add regression coverage in `test/proposal-eligibility.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
