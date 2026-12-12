---
title: Show the agreed reviewer and response window in a first-task preview
outcome: Volunteers can see who plans to respond and how long to allow after opening a PR
feature: Review and return
size: M
status: ready
paths: ["src/project.mjs", "src/lint.mjs", "src/first.mjs", "src/cli.mjs", "docs/ADOPTING.md", "test/review-target.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/review-target.test.mjs"]
---
## Goal

Before asking a volunteer to spend quota, let a maintainer publish a reviewer's
agreed response window. Use the task on the default branch as the only source.
The window starts when the volunteer opens a PR. A response can be a request for
changes, an approval or a decline.

## Acceptance

- Add an optional pair of task frontmatter fields. `reviewer` is a string of
  1–39 ASCII letters, digits and single interior hyphens, without an @ prefix.
  Preserve case. `reviewHours` is the number 24 or 48. Both may be absent.
  Treat explicit null, wrong types, a lone field and invalid values as errors.
- Have `lintRepo` name the task file and the invalid or missing field using the
  exact key (`reviewer` or `reviewHours`). Share
  validation with task loading. If an invalid pair reaches the loader, omit both
  fields and keep loading the project. Do not infer a reviewer from a PR author,
  project owner or signing key.
- Carry valid fields at the top level of each loaded task, its `firstPreview`
  result (`swarm first --json`) and its entry in `projectSummaries(...).tasks`
  for `swarm site-data`. Leave both keys absent on legacy tasks.
- Show the login with @, hours and a clear response target in `renderFirst`
  when available. Leave legacy previews and the revision-specific start command
  unchanged. This is display metadata only. Keep selection, claim, signing,
  review eligibility and quorum unchanged. Send no requests or notifications.
- Document an example in `docs/ADOPTING.md` including reviewer opt-in and how to
  withdraw the target. Make clear the target cannot guarantee a merge. Add
  offline regression coverage in `test/review-target.test.mjs`.
