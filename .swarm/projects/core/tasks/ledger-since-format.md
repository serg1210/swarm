---
title: Reject ledger dates that would be read as another year
outcome: swarm ledger --since 12/01 gives an error instead of silently counting from 2001
feature: First contribution
size: S
paths: ["src/ledger-filter.mjs","test/ledger-since-format.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-since-format.test.mjs"]
---
## Goal

`filterReceipts` in src/ledger-filter.mjs is documented to take a YYYY-MM-DD day or an ISO timestamp, but any other string falls through to `Date.parse`. So `swarm ledger --since 12/01` filters from 1 December 2001 and shows the whole ledger, "Dec 1" and "5" do the same, and "2026-02-30T00:00:00Z" rolls into March. Reject a `--since` or `--until` string that is neither a valid day nor a valid ISO timestamp, with the existing "is not a valid date" error; `isoDate` in src/promise.mjs already checks this. Keep YYYY-MM-DD days, ISO timestamps with Z or an offset, Date objects, the inclusive since and exclusive until, and the handling of receipt times unchanged.

## Acceptance

- Pass the pinned ledger-since-format check and the existing test suite offline.
- Add regression coverage in test/ledger-since-format.test.mjs without changing verification rules.
