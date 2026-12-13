---
title: Keep Markdown links and backslashes inside a contributor cell
outcome: Published credits preserve contributor names and the four ledger columns
feature: Volunteer pilot
size: S
status: ready
paths: ["src/ledger-markdown.mjs", "test/ledger-cell-escaping.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-cell-escaping.test.mjs"]
---
## Goal

A name ending in a backslash before a vertical bar can split a Markdown table cell. Square brackets can also turn a name into a link.

## Acceptance

- In ledgerMarkdown, escape backslashes before escaping vertical bars. Also backslash-escape literal square brackets in both handle and runner cells.
- Keep whitespace normalization and worker order. Preserve plain names, totals and the existing empty message.
- Add regression coverage in test/ledger-cell-escaping.test.mjs.
- Keep existing tests passing. Use offline fixtures only.
