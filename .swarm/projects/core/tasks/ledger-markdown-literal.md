---
title: Show handles literally in the Markdown ledger
outcome: A pasted ledger table cannot add Markdown links, HTML or emphasis to a README
feature: First contribution
size: S
paths: ["src/ledger-markdown.mjs","test/ledger-markdown-literal.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-markdown-literal.test.mjs"]
---
## Goal

`swarm ledger --markdown` escapes only pipes, so a handle such as `[docs](https://example.com)` or `<b>*hi*</b>` becomes a link or formatting in the README where a maintainer pastes the table. Backslash-escape the Markdown characters \ ` * _ [ ] < > and | in handles, worker ids and runner names so each renders as typed. Keep the header line, the columns and the existing whitespace folding.

## Acceptance

- Pass the pinned ledger-markdown-literal check and the existing test suite offline.
- Add regression coverage in test/ledger-markdown-literal.test.mjs without changing verification rules.
