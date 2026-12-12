---
title: Let visitors submit a project to GitHub from the public site
outcome: Submit a real proposal without opening a terminal
feature: Project submission
status: blocked
size: M
paths: ["site/submit-project.mjs", "site/adopt.mjs", "site/project-list.mjs", "site/index.html", "test/submit-project.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/submit-project.test.mjs"]
---
## Goal

The deployed Add my repository box generates a terminal command. Build a browser path from a repository URL and a short goal to GitHub’s explicit public submission step. Reuse the project panel from #142 if present.

## Prerequisites

Merge `core/proposal-repo`, `core/proposal-eligibility`, `core/proposal-draft` before enabling this task.

## Acceptance

- Export async prepareProposal(input, goal, lookup). Normalize before lookup. Pass a canonical slug to lookup and return {state:"draft",url} for an eligible project using the three prerequisite modules. Invalid input, missing, moved or private repositories and outages return an actionable state without a URL.
- Wire the actual form, with an accessible error, pending state and retry. Ignore late results for a changed input. Explain public visibility and GitHub sign-in before handing off. Keep the original tab and selection available for readback.
- A preview, share, copy or cancelled GitHub draft cannot count as saved. Keep the CLI preview as an optional maintainer tool.
- Keep the current layout, keyboard controls and reduced motion support. Update the import map for all changed page modules using the first 12 hex digits of their SHA-256 hash. Keep `test/site-modules.test.mjs` passing.
- Add regression coverage in `test/submit-project.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
