---
title: Read all pages of saved proposals and report incomplete results
outcome: Find an older proposal after new issues arrive and preserve matches when GitHub is unavailable
feature: Saved proposals
status: ready
size: S
paths: ["site/proposal-feed.mjs", "test/proposal-feed.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-feed.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-feed.mjs` for the saved proposals flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export async readProposals(get, parse). Call get(page) from page 1 for batches of 100 GitHub issues in ascending creation order, all states. parse(issue) returns a sanitized record or null. Return {records, complete}. Deduplicate by issue number and keep only parsed records.
- Stop at a short page. On errors, malformed batches, a repeated full page or the 20-page bound, return valid records already seen and complete false. Make no writes. Never count ordinary issues, comments or pull requests as proposals.
- Add regression coverage in `test/proposal-feed.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
