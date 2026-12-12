---
title: Accept a public GitHub repository address and reject ambiguous links
outcome: Paste a project URL without accidentally submitting a subpage or a different repository
feature: Project submission
status: ready
size: S
paths: ["site/proposal-repo.mjs", "test/proposal-repo.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-repo.test.mjs"]
---
## Goal

Implement the following interface in `site/proposal-repo.mjs` for the project submission flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export proposalRepo(input). Return a lowercase owner/repo or null. Accept simple slugs and https://github.com/owner/repo with surrounding whitespace and an optional trailing slash.
- Validate raw input before URL normalization. Reject extra path segments, credentials, ports, query, fragment, encoded separators, dot segments and shell options. Keep them out of commands. Preserve dots and underscores inside repository names.
- Add regression coverage in `test/proposal-repo.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
