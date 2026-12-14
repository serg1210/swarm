---
title: Remove invisible characters from task titles
outcome: An external title cannot hide, reorder or pad text on the board
feature: First contribution
size: S
paths: ["src/catalog-tasks.mjs","test/catalog-title-clean.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/catalog-title-clean.test.mjs"]
---
## Goal

publicTitle in src/catalog-tasks.mjs keeps bidi overrides (U+202A to U+202E, U+2066 to U+2069) and control characters, and treats a title made only of zero-width characters (U+200B to U+200D, U+2060) as non-blank. When the 160 code point cut lands after a space, a space is left before the ellipsis. Remove those characters, skip titles that are blank afterwards, and trim before adding the ellipsis. The joiners U+200C and U+200D are the exception (#250): keep them between letters of scripts that need them, such as Persian and Devanagari, and inside emoji sequences, and remove them everywhere else. Keep the existing folding, the 160 code point limit and whole emoji.

## Acceptance

- Pass the pinned catalog-title-clean check and the existing test suite offline.
- Add regression coverage in test/catalog-title-clean.test.mjs without changing verification rules.
