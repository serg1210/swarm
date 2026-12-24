---
title: Accept issue links copied from a comment in swarm import-issue
outcome: swarm import-issue works with a link such as …/issues/73#issuecomment-123
feature: First contribution
size: S
paths: ["src/import-issue.mjs","test/import-issue-comment-link.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/import-issue-comment-link.test.mjs"]
---
## Goal

`issueSource` in src/import-issue.mjs only accepts a bare issue URL. GitHub's "Copy link" on a comment gives `https://github.com/org/repo/issues/73#issuecomment-123`, and `swarm import-issue` refuses it with "Use a GitHub issue URL such as …". Accept a `#` fragment after the issue number and ignore it, so the result is the same as for the bare URL (repository, number, canonical url and id). Keep refusing query strings, pull request URLs, other hosts and invalid owners or repositories.

## Acceptance

- Pass the pinned import-issue-comment-link check and the existing test suite offline.
- Add regression coverage in test/import-issue-comment-link.test.mjs without changing verification rules.
