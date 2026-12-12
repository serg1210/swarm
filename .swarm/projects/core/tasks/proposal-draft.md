---
title: Prepare a project proposal that GitHub can save and Swarm can find
outcome: Review a prefilled public proposal with a durable repository identifier before sending it
feature: Project submission
status: ready
size: S
paths: ["site/proposal-draft.mjs", "test/proposal-draft.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-draft.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-draft.mjs` for the project submission flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export proposalDraft({repo, id, goal}) returning a GitHub new issue URL or null. Require a lowercase slug, positive safe integer repository id and a trimmed, single-line goal of 1–280 characters. Reject control characters and HTML comment delimiters in the goal.
- Use the Swarm issue tracker. Set title to [Project] owner/repo and start the body with `<!-- swarm-project:v1 ID owner/repo -->` on its own line. Include the canonical HTTPS project URL and goal. Encode all parameters safely. Create no issue, label, assignment or implied acceptance here.
- Add regression coverage in `test/proposal-draft.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
