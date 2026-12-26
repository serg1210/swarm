---
title: Show GitHub titles on the page without hidden direction marks
outcome: Titles from GitHub read on the project page as they are written, with nothing reversed or hidden
feature: Security
size: S
after: ["discovery-label-words"]
paths: ["site/discovery-view.mjs","site/index.html","test/discovery-hidden-text.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/discovery-hidden-text.test.mjs"]
---
## Goal

`esc` in site/discovery-view.mjs prepares text from GitHub (issue and milestone titles, repository descriptions, labels) for the community project view and, through site/upstream.mjs, for "Browse all work". It escapes HTML but passes direction overrides and invisible characters through. An issue titled `Fix docs \u202Egnp.exe` is shown as `Fix docs exe.png`. Nothing closes the override, so in "Browse all work" one inside a milestone title also reverses the assignee names after it on the same line.

Make `esc` remove the bidirectional embeddings, overrides and isolates (`\u202A` to `\u202E`, `\u2066` to `\u2069`), the zero-width space, word joiner and byte order mark (`\u200B`, `\u2060`, `\uFEFF`), Unicode tag characters (`\u{E0000}` to `\u{E007F}`), and control characters other than tab, line feed and carriage return. Keep the zero-width joiner and non-joiner (`\u200D`, `\u200C`), which emoji and some scripts need. HTML escaping, empty output for `null` and `undefined`, the line breaks in the contribution brief, and all other markup stay unchanged. Write the characters as `\u` escapes, never literally. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned discovery-hidden-text check and the existing test suite offline.
- Add regression coverage in test/discovery-hidden-text.test.mjs without changing verification rules.
