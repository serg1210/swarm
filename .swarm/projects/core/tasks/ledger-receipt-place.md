---
title: Count a signed receipt once, in the place it belongs
outcome: A copy of a merged receipt no longer adds tasks, lines or cost to anyone's credit
feature: Trusted delivery
size: S
paths: ["src/receipt.mjs","test/ledger-receipt-place.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ledger-receipt-place.test.mjs"]
---
## Goal

`readLedger()` in `src/receipt.mjs` marks a receipt `valid` when its signature checks out and never
looks at where the file is. The same signed file saved a second time as
`.swarm/receipts/core/one/copy.json`, or under another task or project, therefore counts again:
`swarm ledger` reports 2 tasks, 14 lines and $1.00 for one merged task of 7 lines and $0.50, and
`swarm stats`, the badge and the project page repeat it.

Mark an entry `valid` only when it is also at its own path,
`.swarm/receipts/<project>/<task>/<signer id>.json`, with the project, task and signer id taken from
the signed receipt. That is where `checkSubmission()` already requires a new receipt to be. A copy
anywhere else counts for nothing: under another file name, another worker's id, another task or
project, in a folder below the task's, or directly in `.swarm/receipts/`. It stays in the returned list
with its fields and `valid: false`, so the ledger's `invalidReceipts` total shows it.

What must not change: two workers' receipts for one task each count, since a project may accept a task
more than once, and so do tasks of the same name in two projects. An altered receipt and a file
holding `{}` are still invalid, a file that is not JSON is still skipped, and entries stay sorted by
their time, oldest first. Which tasks count as done (`completedTasks()` in `src/project.mjs`) is a
separate question; leave that file alone.

## Acceptance

- Pass the pinned ledger-receipt-place check and the existing test suite offline.
- Add regression coverage in test/ledger-receipt-place.test.mjs without changing verification rules.
