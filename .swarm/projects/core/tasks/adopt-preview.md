---
title: Preview a public repository and shortlist issues for its maintainer
outcome: Paste a GitHub URL to see which issues and checks could support a first contribution
feature: Add my repository
size: M
paths: ["src/adopt.mjs", "src/cli.mjs", "docs/ADOPTING.md", "test/adopt.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/adopt-preview.test.mjs"]
---
## Goal

A maintainer wants to see what adopting Swarm would involve before configuring a
project. Add `swarm adopt <owner/name|https://github.com/owner/name> [--json]`
to the CLI, help and adopting guide. This first step only reads public data.

## Acceptance

- Accept exactly one repository and optional JSON output. Accept a single trailing
  slash on the HTTPS URL. Reject credentials, ports, query strings, fragments,
  encoded or extra path segments, other hosts, other flags and malformed names
  before discovery. Use validateRepo from src/sponsor.mjs.
- Export `previewAdoption(input, { discover = previewSponsor } = {})` in
  src/adopt.mjs. Pass the normalized slug and `{ dryRun: true }` to discover.
  Reuse its policy checks, eligible ordering, issue cap and existing-project
  guidance. Propagate failures. No checkout, identity, writes, sign-up or agent.
- Return and print as JSON at least
  `{ repo, repositoryId, base, permission, more, excluded, checks, candidates }`.
  checks is the detected project.verify list. Map each eligible issue to
  `{ issue, title, url, author, status: "draft" }` with null for an unknown author.
  Exclude issue titles starting with [swarm] (case insensitive) to avoid importing
  coordination logs. Discard all other issue fields. Never carry discovery's ready
  status into a task. This is separate from the pre-listing checks in
  [#106](https://github.com/serg1210/swarm/issues/106).
- Human output shows the repository, pinned base, policy evidence, proposed
  checks marked unrun, authors, links, exclusions and any partial scan. Explain
  how to label an unassigned issue when empty. State that setup requires owner
  approval, editable paths, an offline test and a reviewer. READ can inspect
  the same list but cannot authorize onboarding. Print terminal-safe text.
- Add offline CLI tests with a stub gh, including an opt-out and a partial scan.
  Keep the sponsor and native task flows unchanged.
