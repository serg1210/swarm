---
title: Measure first contributions and repeat requests from a local pilot log
outcome: See where volunteers stop and whether outside maintainers ask for a second fix within a week
feature: Review and return
size: M
paths: ["src/pilot-outcomes.mjs", "docs/PILOT.md", "test/pilot-outcomes.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/pilot-outcomes.test.mjs"]
---
## Goal

Give the pilot lead an offline way to evaluate docs/ISSUE-TO-REPEAT.md. The
ledger cannot tell us who declined a preview or requested more work. Use manually
confirmed events. Keep the record private and print aggregate counts only.
Use the [five-person pilot](https://github.com/serg1210/swarm/issues/104) as
the input source. Leave live shortlisting and collecting feedback to that issue.

## Acceptance

- Export `pilotOutcomes({ attempts, adoptions }, asOf)` from src/pilot-outcomes.mjs.
  Also support `node src/pilot-outcomes.mjs FILE AS_OF` from a source checkout.
  Print the result as JSON. On invalid input exit nonzero without echoing private
  rows. Importing the module does nothing. No network, persistence or tracking.
- attempts has one row per invited volunteer, with required boolean unaided
  (previewed without help), optional ISO timestamps startedAt, verifiedPrAt and
  mergedAt, plus boolean independent when merged. A declined or failed preview
  still counts as invited. Require a start before a verified PR and a verified PR
  before a merge. Allow ties. Count independent merges within 24 hours of that PR.
- adoptions has one row per external public repository after its first independently
  verified outside contribution merges. Require repo (owner/name), issue, mergedAt
  and setupMinutes (finite nonnegative active maintainer time). Optional next is
  { issue, requestedAt }, a confirmed request from that maintainer. Count it only
  for a different issue strictly after merge and at most seven days later. Otherwise
  count pending until seven days have elapsed, then expired. Ignore future requests
  for earlier as-of reports. Reject future first merges and future attempt events.
- Return exactly the flat counts in the protected tests. Sum setupMinutes. Use
  positive safe integers for issue numbers and UTC ISO timestamps ending in Z.
  Reject invalid dates, malformed rows and duplicate repos (case insensitive).
  Seven days means 168 hours. Use no ambient clock.
- Document a complete synthetic example, command, field definitions and consent
  guidance in docs/PILOT.md. Keep raw data outside Git. Never ask for names,
  credentials or prompts. Add offline unit and CLI coverage.
