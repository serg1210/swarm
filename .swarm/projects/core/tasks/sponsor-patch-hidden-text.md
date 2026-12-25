---
title: Refuse hidden characters in sponsored patches
outcome: The code a volunteer reads in a sponsored patch is the code that runs
feature: Security
size: S
paths: ["src/sponsor-tree.mjs","test/sponsor-patch-hidden-text.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/sponsor-patch-hidden-text.test.mjs"]
---
## Goal

`buildCandidate` in src/sponsor-tree.mjs turns the text an agent submits for sponsored work into the patch a volunteer reviews. It refuses bidirectional controls, so submitted code cannot display differently than it runs, but it accepts every other invisible format character. `role === "admin\u200B"` reads as `role === "admin"` in a terminal and in a diff, and text written in Unicode tag characters (`\u{E0001}` to `\u{E007F}`) does not show at all.

Refuse submitted text that contains a format character (`\p{Cf}`) the approved base version of the same file does not already contain. A new file has no base version. A file that already has such a character, for example a byte order mark at its start, can still be edited. Two characters stay allowed everywhere, because emoji and some scripts need them: the zero-width joiner and non-joiner (`\u200D`, `\u200C`). Say in the error that the text contains hidden characters.

Bidirectional controls stay refused in submitted text even when the base has them. Reading base files with `baseFiles`, the control character rule, the size limits and accepted patches stay unchanged. Write the characters as `\u` escapes in source and tests.

## Acceptance

- Pass the pinned sponsor-patch-hidden-text check and the existing test suite offline.
- Add regression coverage in test/sponsor-patch-hidden-text.test.mjs without changing verification rules.
