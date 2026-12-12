---
title: Give each approved project a unique repository and project key
outcome: Two repositories with a project named core can both appear in the catalog
feature: Approved listings
status: ready
size: S
paths: ["src/catalog-entries.mjs", "test/catalog-entries.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/catalog-entries.test.mjs"]
---
## Goal

Implement the following interface in `src/catalog-entries.mjs` for the approved listings flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export catalogEntries(registry) for the {projects:[...]} shape in src/registry.json. From trusted registry rows only, return an array of {repo, project, key, name} in input order. Lowercase owner/repo, validate project ids like core or web-ui and form the key owner/repo#project. Use the first row per key.
- Require a nonempty trimmed name. Skip malformed rows, extra paths and unsafe slugs. Never let a proposed issue become an approved entry. Do not mutate the source or require a local manifest.
- Add regression coverage in `test/catalog-entries.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
