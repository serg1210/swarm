---
title: Bring the security page up to date with the code
outcome: The security page covers every agent Swarm starts and says who may approve their own work
feature: Docs
size: M
paths: ["docs/SECURITY.md","test/docs-security-current.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/docs-security-current.test.mjs", "node --test .swarm/projects/core/tasks/docs-security.test.mjs"]
---
## Goal

docs/SECURITY.md is what a volunteer or a maintainer reads before trusting Swarm. Under "What Swarm protects against" it has fallen behind the code in four places. Correct them.

- **OpenCode is missing.** `swarm first`, `connect` and `run` offer three agents (`guidedNames` in src/runners/index.mjs), and the page describes only the Claude and Codex runners. Add an "*OpenCode runner:*" entry in the same style. src/runners/opencode.mjs shows the facts: read, search and edit tools only, no shell, web access or subagents, no file outside the clone, and the repository's own OpenCode config is ignored.
- **"A worker cannot approve its own work" is not always true.** A project can set `review.ownerMayApprove`, and then a maintainer's own review counts once for their own submission (src/quorum.mjs, src/merge.mjs). Both projects in this repository set it. State the rule as the default and name the exception. Do not say without qualification that reviews count only from other keys.
- **Protected files are incomplete.** "Some files a contribution may never change" leaves out `precedents.md`, which `ALWAYS_PROTECTED` in src/project.mjs lists.
- **The credential check is missing.** Before anything is pushed, Swarm scans the change, the pull request text and the receipt for credential-like strings and stops the submission on a match (src/secrets.mjs, `refuseSecrets` in src/worker.mjs). Add this next to "Your credentials are not read".

The page is 997 words and the existing docs-security check allows 1000. Shorten other sentences without dropping a protection or a limit. The checks look for these words, so keep them where they are: "permission profile", "base branch", "base commit", "Symlinks and submodules", "several keys", "Self-reported", `--restricted`, `--unsafe-no-sandbox`, `sandbox.network` and `"autoUpdate": false`. In the credential entry use the word "scans". Keep the approval rule in one list entry that says "own work" or "own submission", names `review.ownerMayApprove` and still says that a rejection blocks the merge. Keep the three section headings, the opening words "Some files a contribution may never change", the Claude, Codex and connector entries, and the rest of the content.

## Acceptance

- Pass the pinned docs-security-current check, the docs-security check and the existing test suite offline.
- Add regression coverage in test/docs-security-current.test.mjs without changing verification rules.
