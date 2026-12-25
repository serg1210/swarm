---
title: Keep names in the ledger table from pinging people
outcome: Pasting the ledger into a release note or issue notifies nobody and strikes out no names
feature: Ledger
size: S
paths: ["src/ledger-markdown.mjs","test/ledger-markdown-mention.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-markdown-mention.test.mjs"]
---
## Goal

`swarm ledger --markdown` is made for pasting into GitHub. A worker may choose any handle, and ledgerMarkdown in src/ledger-markdown.mjs leaves two kinds of GitHub markup active: `@octocat` stays a mention, so pasting the table into an issue or a release note notifies that person, and `~~sam~~` is shown struck out. In handles, worker ids and runner names, put a zero-width space (written `\u200b` in the source) after every `@`, as src/digest.mjs does, and backslash-escape `~`. Keep the characters that are already escaped, the whitespace folding, the header line and the columns unchanged.

## Acceptance

- Pass the pinned ledger-markdown-mention check and the existing test suite offline.
- Add regression coverage in test/ledger-markdown-mention.test.mjs without changing verification rules.
