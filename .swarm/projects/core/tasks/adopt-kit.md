---
title: Prepare one reviewable setup proposal for an approved issue
outcome: Inspect the exact files and review steps for one onboarding PR without changing the target repository
feature: Add my repository
size: M
status: blocked
paths: ["src/adopt-kit.mjs", "src/cli.mjs", "docs/ADOPTING.md", "test/adopt-kit.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/adopt-kit.test.mjs"]
---
## Goal

Promote after core/adopt-preview, core/issue-draft and core/review-target.
Start with public JavaScript projects whose only detected check is npm test.
Generate the content for one maintainer-owned setup PR. Keep the target checkout,
branch, CI, permissions and GitHub untouched.

## Acceptance

- Add `swarm adopt <repo> --plan FILE --json` to help and the guide. Read a
  local JSON plan containing repo (canonical slug), repositoryId, base, issue,
  title, outcome, goal, acceptance, paths, testSource, reviewer and reviewHours.
  Show a complete example and explain that the maintainer supplies the test.
  Keep the original preview unchanged when no plan is specified.
- Always call previewAdoption again on the requested repository. Export synchronous
  `adoptionKit(preview, plan)` from src/adopt-kit.mjs. Compare fresh repo, numeric
  repository ID and full 40-character lowercase hex base to the plan. Require
  ADMIN, the exact npm check, and the selected eligible candidate with matching
  canonical URL. Stop on missing or changed data, invalid reviewer pairs and
  unsupported checks. Ignore all unrecognised plan fields and reporter text.
- Reuse issueDraft for scope and acceptance. Bind the agreed reviewer and hours
  to the task as in review-target. Return JSON with repo, repositoryId, base,
  issue, a files map of exactly three relative paths to UTF-8 text, and a
  nonempty nextSteps array. Emit a core project.json with the fixed npm test,
  network disabled, quorum one, self-approval disabled and the narrow file list.
  Include issue-N.md as a draft plus its protected issue-N.test.mjs.
- List the manual steps in order. Inspect scope and test source, check the
  target branch and collisions, reproduce checks offline, confirm the reviewer,
  add the pinned CI verification from docs/ADOPTING.md, check branch protections,
  then review the diff in a single setup PR. Activate the task only after review
  by editing its status and running lint. Run sync only after merge. A project
  listing is separate. Never run the proposed checks, write the returned files,
  push a branch, call an agent or post to GitHub.
- Add offline CLI tests for changed eligibility, missing flags, and a successful
  stubbed discovery. Round-trip the proposed files through loadProjects and lintRepo.
