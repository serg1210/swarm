---
title: Say why swarm adopt could not read the repository
outcome: A maintainer whose repository cannot be read is told the cause, such as a wrong name or a missing sign-in
feature: Adoption
size: S
paths: ["src/sponsor-preview.mjs","test/preview-github-reason.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/preview-github-reason.test.mjs"]
---
## Goal

`swarm adopt owner/name` and `swarm sponsor owner/name` read GitHub through `github` in src/sponsor-preview.mjs. When the `gh` call fails for any reason, it drops what `gh` said and always throws "Could not read GitHub data. Check gh authentication, access and rate limits." A maintainer whose repository is not on GitHub yet, or who mistyped its name, is sent to check a sign-in that works, and in a session where GitHub's GraphQL API is refused nothing says so.

Keep the message starting with "Could not read GitHub data" and let the rest name the cause:

- `gh` is not installed: say that the `gh` CLI (https://cli.github.com) is needed.
- `gh` exits with code 4 or reports HTTP 401: say to run `gh auth login`.
- Any other failure: give the first non-empty line `gh` wrote to stderr, for example `gh: Could not resolve to a Repository with the name 'you/tilewright'.` Show it as one line of at most 200 characters, with control and hidden characters (`\p{C}`) replaced by spaces.
- `gh` wrote nothing to stderr, or its answer is not JSON: keep today's sentence.

Never put the `gh` command line, the query or what `gh` wrote to stdout in the message. Keep the calls, their limits, and every other error of this module unchanged.

## Acceptance

- Pass the pinned preview-github-reason check and the existing test suite offline.
- Add regression coverage in test/preview-github-reason.test.mjs without changing verification rules.
