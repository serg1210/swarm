---
title: Correct the required checks and the file map in ARCHITECTURE.md
outcome: A maintainer requires checks that exist, and a contributor finds every part of the repository
feature: Docs
size: S
paths: ["docs/ARCHITECTURE.md","test/docs-architecture-map.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/docs-architecture-map.test.mjs"]
---
## Goal

docs/ARCHITECTURE.md disagrees with the repository in three places. Correct them.

1. **Required checks.** Step 4 of "Adopting Swarm in another repository" says to require the `swarm-verify` status check. `swarm-verify` is the workflow's name. The check it reports is its job, `verify`. A branch rule that waits for `swarm-verify` never passes, so no pull request can merge. Name the two checks that `swarm adopt <owner/name> --require-checks` requires (`requireChecks` in src/adopt-kit.mjs): `verify` and `swarm-review`. Say that `swarm-review` needs the review gate's workflows on the default branch first, and link to ADOPTING.md#set-up-ci.
2. **Layout.** The block under "## Layout" lists `plugin/` and `gtm/` and leaves out the other top-level folders: `docs/`, `eval/`, `experiments/`, `scripts/`, `site/`, `test/` and `tools/`. It also leaves out files that need two approvals in `.swarm/projects/core/project.json` (`review.tiers`): `src/quorum.mjs`, `src/review-policy.mjs`, `src/review-status.mjs`, `src/open.mjs` and `src/util.mjs`. Add a line with a few words for each, in the same format: path, spaces, description. Write folders with a final `/`. The block does not have to list every other module.
3. **Files a contribution can never change.** The paragraph after the block names the project manifest, task files, CI workflows and receipts. `ALWAYS_PROTECTED` in src/project.mjs also has `precedents.md`, signed reviews, `.git/` and `.gitmodules`, and the core project also protects `plugin/`. Name them all in that paragraph, which starts "Agents do the work on all of this code".

Leave the other sections and the code unchanged.

## Acceptance

- Pass the pinned docs-architecture-map check and the existing test suite offline.
- Add regression coverage in test/docs-architecture-map.test.mjs without changing verification rules.
