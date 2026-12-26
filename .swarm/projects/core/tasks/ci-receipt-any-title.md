---
title: Check every pull request that adds a receipt as a submission
outcome: Renaming a pull request no longer lets a malformed submission skip the signature, scope and task checks
feature: Trusted delivery
size: S
after: ["lint-unplanned-tasks","next-step-run","no-project-next-step","one-writer-per-file","prove-command"]
paths: ["src/cli.mjs","test/ci-receipt-any-title.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/ci-receipt-any-title.test.mjs"]
---
## Goal

The `ci` command in `src/cli.mjs` decides from `--title` alone how it checks a pull request. A
title starting with `[swarm] ` gets `checkSubmission()` and the task's own checks. Any other title only
gets the project's checks. The author picks the title, so a branch that `swarm ci` rejects as a
submission (its receipt commit also changes the protected test, say) passes when it is retitled
"Tidy up a comment", and its receipt would then count in the ledger.

Let the change decide as well. When the diff from the merge base to `HEAD` leaves a new or altered
file under `.swarm/receipts/`, check the pull request as a submission under any title, such as
"Tidy up a comment", an empty one, or "swarm p/t: T" without the brackets. A valid submission then
passes under all of them. What fails: a receipt commit that changes anything else, the work and its
receipt squashed into one commit, a made up receipt, a merged receipt that was altered, and one that
was copied or moved to another file name. When the title does not start with `[swarm] `, print a line
containing "adds or alters a receipt", so the author understands the result.

What must not change: a `[swarm] ` title is still checked as a submission, also when there is no
receipt, and prints no such line. A pull request that only removes receipts stays ordinary, because
reverting a merged submission does that (`swarm recover`). So does one that touches no receipt: a
maintainer's edit of a task's test, or a branch that started before a receipt was merged. Those still
have to pass the project's checks. Project rules still come from the merge base.

## Acceptance

- Pass the pinned ci-receipt-any-title check and the existing test suite offline.
- Add regression coverage in test/ci-receipt-any-title.test.mjs without changing verification rules.
