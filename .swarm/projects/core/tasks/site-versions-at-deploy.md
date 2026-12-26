---
title: Let the deploy version the page's modules
outcome: A change to a page module needs no hash edit, so it cannot fail on a stale hash or conflict over one
feature: Effective loop
size: M
paths: ["scripts/pages-activity.mjs","scripts/site-modules.mjs","test/site-modules.test.mjs","site/index.html","AGENTS.md","test/site-versions-at-deploy.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/site-versions-at-deploy.test.mjs"]
---
## Goal

`test/site-modules.test.mjs` fails after any change to a `site/*.mjs` module until someone also writes
the first 12 hex characters of the file's sha256 into the import map in `site/index.html`. Agents
that cannot run commands lose an attempt to it, and two changes to modules on neighbouring lines of the
map conflict although the modules have nothing in common. Write the versions at deploy time instead.

- When `node scripts/pages-activity.mjs` runs as the Pages job (its last step before the upload; the
  workflow stays as it is), after writing `site/data.json` it replaces the import map in
  `site/index.html` with one entry `"./x.mjs": "./x.mjs?v=<first 12 hex of the file's sha256>"`
  for each local module the page imports, directly or through another module, listed in the
  committed map or not. Nothing else in the page changes. If the page has no import map, or a
  module it imports is missing, the script exits with an error, so nothing is deployed. Put the
  code in a new `scripts/site-modules.mjs`.
- `test/site-modules.test.mjs` no longer compares the committed versions with the files. It still
  checks that the import map comes before the module script and that every imported name is exported
  by its module, and it now checks what the deploy writes, on a copy in a temporary directory.
- Leave the committed map as it is: open contributions still edit it. Update only the comment above it
  and the sentence about import-map hashes in `AGENTS.md`: nobody needs to edit the versions.

What must not change: importing `scripts/pages-activity.mjs` still has no side effects, its exports
and its check of the repository and branch stay the same, and no workflow file is edited.

## Acceptance

- Pass the pinned site-versions-at-deploy check and the existing test suite offline.
- Add regression coverage in test/site-versions-at-deploy.test.mjs without changing verification rules.
