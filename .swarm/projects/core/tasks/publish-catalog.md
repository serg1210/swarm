---
title: Generate the Pages catalog from the same registry as the CLI
outcome: Merging an approved registry entry makes it visible on the next successful deployment
feature: Approved listings
status: blocked
size: L
paths: ["src/publish-catalog.mjs", "src/cli.mjs", "docs/ADOPTING.md", "test/publish-catalog.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/publish-catalog.test.mjs"]
---
## Goal

Reproduction on 8612195: add an external registry entry, then compare swarm projects with swarm site-data. The CLI sees three projects and the website sees two. Make both paths agree without creating a local copy of an external manifest.

## Prerequisites

Merge `core/catalog-entries`, `core/catalog-snapshot`, `core/catalog-tasks` before enabling this task.

## Acceptance

- Export async buildCatalog(registry, local, load) returning catalog rows. load(entry) returns an external summary or null. Resolve only approved pairs and preserve local histories and signed totals. Treat an external failure as unavailable and prevent it from hiding any other listing.
- Connect the default Pages site-data build to this function and registry. Keep custom fixture checkouts usable. Implement a bounded read of public external project summaries using repository data from approved sources only. Do not execute external code. Filter tasks and include the verified repository id when available for tracking.
- Test a registry-only addition and removal, duplicate project ids, a missing external feed and an unchanged local ledger. Document the approval and publication sequence and required public data format. Maintain the existing Pages build command.
- Add regression coverage in `test/publish-catalog.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
