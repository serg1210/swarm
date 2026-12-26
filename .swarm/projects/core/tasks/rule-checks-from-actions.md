---
title: Report a merge rule that accepts its checks from any source
outcome: A maintainer is told their merge gate is in place only when GitHub Actions itself has to report both checks
feature: Trusted delivery
size: S
after: ["setup-asks-vision"]
paths: ["src/adopt-kit.mjs","test/rule-checks-from-actions.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/rule-checks-from-actions.test.mjs"]
---
## Goal

`swarm adopt <owner/name> --require-checks` (`requireChecks()` in `src/adopt-kit.mjs`) creates a ruleset
that requires `verify` and `swarm-review` from GitHub Actions: each check carries
`integration_id: 15368`. When a ruleset of that name already exists, it only compares the names of the
required checks. A check that was removed and added again in GitHub's settings has no such id, and then
any account with write access can report it. The command still prints "The rule is already there:
nothing changed.", so the maintainer believes the gate is enforced.

Accept the existing rule only when it requires both `verify` and `swarm-review` with
`integration_id` 15368. When the id of either is missing, `null` or another number, fail with the
command's usual error for a rule that is not good enough. It must name the check in backticks, contain
"GitHub Actions", and end the way the others do: "Nothing was changed. Fix or delete it under Settings,
Rules, then run this again."

What must not change: the rule Swarm writes is still recognised, in any order and next to other
required checks, whatever source those have. A rule that does not require one of the two checks at all
still says "does not require `swarm-review`". The command never edits or deletes an existing rule, and
the rule it creates stays the same.

## Acceptance

- Pass the pinned rule-checks-from-actions check and the existing test suite offline.
- Add regression coverage in test/rule-checks-from-actions.test.mjs without changing verification rules.
