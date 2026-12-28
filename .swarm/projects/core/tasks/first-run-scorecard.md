---
title: "Count first verified contributions and the token cost of all attempts"
outcome: "A pilot lead can spot inflated output and missing usage before claiming an improvement"
feature: "First verified task"
size: "M"
status: "draft"
paths: ["src/first-run-scorecard.mjs","test/first-run-scorecard.test.mjs","docs/PILOT.md"]
---
## Goal

Extend the local pilot analysis with a pure offline comparison over anonymous slot, arm, attempt ID, event times, outcome, input and output totals, avoidable tokens, review minutes and independently audited retained production additions. Keep the existing pilot data format usable. The organizer supplies audited line counts. No network, raw logs, identity data, automatic diff classifier or dashboard.

Pin a fixture with one unsuccessful and one accepted run in the same arm. Include retries, QA and review. Make declined invitations and missing usage visible separately. Use the PRD formulas, with one observation per assignment and one cost per distinct call.

Show verified outcomes, reversions and review effort next to LOC. A zero-token denominator is undefined. A deletion-only success earns an outcome.

## Acceptance
Profile: behavior
- [Engineering E1 | task-1] 120 retained production lines and 800,000 tokens across both runs yield 150 LOC per million. Repeating a call ID cannot inflate either total.
- [Product P1 | review] Compare two invitations with one passing PR in 24 hours. Confirm 50% activation and 12% waste at 96,000 avoidable tokens. Missing usage suppresses an efficiency verdict.

## Before publication

See [the pilot PRD](../../../../docs/FIRST-VERIFIED-TASK.md). Keep this task in draft until a maintainer pins `first-run-scorecard.test.mjs` beside it, confirms the expected failure and passing fix, and binds that test as `task-1` in `verify`. Run the project suite as well.
