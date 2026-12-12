---
title: Recognize a saved GitHub proposal without treating a draft as submitted
outcome: A real GitHub issue gives the submitter a permanent tracking link
feature: Saved proposals
status: ready
size: S
paths: ["site/proposal-record.mjs", "test/proposal-record.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-record.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-record.mjs` for the saved proposals flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export proposalRecord(issue) returning {repo, id, number, state, url} or null. Require a positive issue number, state open or closed, the exact Swarm issue URL matching that number and a unique first-line `<!-- swarm-project:v1 ID owner/repo -->` marker. Match the title [Project] owner/repo exactly and validate the lowercase slug and positive safe id.
- Ignore PRs, copied or malformed markers and unrelated issues. Discard body text and user data. A record proves submission only. Never grant approval from user-controlled text.
- Add regression coverage in `test/proposal-record.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
