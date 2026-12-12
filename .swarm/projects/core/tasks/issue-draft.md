---
title: Turn one GitHub issue into a draft task with a protected acceptance test
outcome: Review a proposed fix, its allowed files and its acceptance test before opening work to volunteers
feature: Add my repository
size: M
paths: ["src/issue-draft.mjs", "test/issue-draft.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/issue-draft.test.mjs"]
---
## Goal

Give the onboarding flow a pure renderer for one maintainer-scoped JavaScript fix.
Discovery supplies the issue number. The maintainer supplies the wording, file
list and an offline Node test. Never turn a reporter's text into agent instructions.
Use the existing frontmatter format in src/util.mjs and src/project.mjs.
This is the step after [issue import](https://github.com/serg1210/swarm/issues/105).
Keep fetching, duplicate checks and writing files in the caller. The renderer
also works before a new repository has a Swarm project.

## Acceptance

- Export synchronous `issueDraft({ repo, issue, title, outcome, goal, acceptance,
  paths, testSource })` from src/issue-draft.mjs. Return exactly
  `{ id, markdown, testSource }`. Issue 7 maps to id issue-7. This function only
  returns data. Never run or write a file. Ignore extra issue fields and commands.
- Validate the repository with validateRepo and require a positive safe integer
  issue. Require nonblank string fields, single-line title and outcome (at most
  120 characters each) and a nonempty array of nonblank acceptance strings.
  Reject line breaks in each acceptance item and control characters in metadata.
  Preserve the supplied nonblank testSource byte for byte.
- For this first integration accept 1–10 distinct, literal file paths below src/
  or test/ ending in .js, .mjs or .cjs. Use only ASCII letters, digits,
  underscores, periods and hyphens within segments. Reject empty, dot, dot-dot
  and hidden segments, globs, absolute paths and backslashes. The maintainer
  checks the file list against the target repository before promotion.
- Emit a size S, status draft Markdown task for project core. JSON-quote metadata
  so a value like "true" stays text. Set paths to the exact list and verify to
  the single fixed command `node --test .swarm/projects/core/tasks/issue-N.test.mjs`.
  Include the canonical GitHub issue URL, a Goal section and an Acceptance list.
  Leave review metadata to the setup step. The agent may never edit the pinned test.
- Add offline round-trip and failure tests in test/issue-draft.test.mjs.
