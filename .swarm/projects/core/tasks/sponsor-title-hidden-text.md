---
title: Remove hidden characters from sponsored issue titles
outcome: The issue title a volunteer reads in a sponsor preview is the same text their agent receives
feature: Security
size: S
paths: ["src/sponsor.mjs","test/sponsor-title-hidden-text.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/sponsor-title-hidden-text.test.mjs"]
---
## Goal

`tasksFromIssues` in src/sponsor.mjs copies issue titles, written by anyone on GitHub, into the preview that `swarm sponsor` prints and the `swarm_sponsor` connector tool returns to an agent. It replaces control characters and bidirectional controls with spaces but keeps every other invisible format character. A title such as `Fix the typo` followed by Unicode tag characters (`\u{E0001}` to `\u{E007F}`) looks like "Fix the typo" to a person, while the agent also receives the hidden text. A title made only of zero-width spaces (`\u200B`) or word joiners (`\u2060`) is listed as an eligible issue with an empty name.

Replace all format characters (`\p{Cf}`) and the line and paragraph separators (`\u2028`, `\u2029`) in titles with spaces, as control characters are now. The exception is a zero-width joiner or non-joiner (`\u200D`, `\u200C`) inside a title, which emoji and some scripts need: keep it. Skip an issue whose title has nothing visible left, joiners included. The paths named in the reasons `consent` returns go through the same helper and must be cleaned the same way. Keep the 120 character limit, the trimming and every other eligibility rule unchanged.

## Acceptance

- Pass the pinned sponsor-title-hidden-text check and the existing test suite offline.
- Add regression coverage in test/sponsor-title-hidden-text.test.mjs without changing verification rules.
