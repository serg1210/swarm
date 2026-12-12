---
title: Restore a saved proposal and show its actual review status
outcome: A submitter can reload or use another device and see the same permanent GitHub issue
feature: Saved proposals
status: blocked
size: M
paths: ["site/track-project.mjs", "site/index.html", "test/track-project.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/track-project.test.mjs"]
---
## Goal

Connect the public submission form to real persisted records. Use GitHub issues for durable storage and the merged registry as the authority for acceptance.

## Prerequisites

Merge `core/submit-project`, `core/proposal-record`, `core/proposal-history`, `core/proposal-feed` before enabling this task.

## Acceptance

- Export async trackProposal({repo,id}, get, approved) using readProposals, proposalRecord and proposalHistory. get(page) returns raw issue rows. Return {state, url} with the verified issue URL or null. State may be pending, closed, missing, unknown or listed. Only a matching approved registry identity warrants listed.
- Wire lookups before a repeat proposal, after return from GitHub and from a shareable link in a fresh browser. Fetch all issue states in ascending creation order. Never store credentials in Pages. A duplicate links to the existing record. Closed is distinct from approved. Offer retry on partial data.
- Test cancellation, double clicks, unavailable GitHub, a second browser with empty storage, ordinary issues and a maintainer approval. Document how a maintainer can verify a real submission on the deployed site before release.
- Keep the current layout, keyboard controls and reduced motion support. Update the import map for all changed page modules using the first 12 hex digits of their SHA-256 hash. Keep `test/site-modules.test.mjs` passing.
- Add regression coverage in `test/track-project.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
