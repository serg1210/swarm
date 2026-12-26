---
title: Say on the page which check stopped a contributor's run
outcome: A visitor whose run ends without a pull request reads the failed check in the panel they started it from
feature: One-click start
size: S
paths: ["site/join-confirm.mjs","site/index.html","test/stopped-names-check.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/stopped-names-check.test.mjs"]
---
## Goal

When a run started from the project page gives its task back, the signed release comment on GitHub names the step it did not get past. The page already reads it: the event passed to `joinResult` in site/join-confirm.mjs has it as `step`, and the Activity list shows "did not get past unit-tests". The panel the visitor started from ignores it and only says "Task released. Check your terminal for the reason before retrying."

In the `stopped` state, use the `step` of the matched release event in the text:

- a step name such as `unit-tests` or `policy`: "Task released: it did not get past “unit-tests”. Check your terminal for details before retrying."
- `agent`, which means the AI itself stopped: "Task released: your AI stopped without a finished change. Check your terminal for details before retrying."
- no step, an empty one or a value that is not text: today's sentence.

The step comes from a public comment, so replace control and invisible characters (`\p{C}`) with a space before showing it. The page escapes the text when it draws it, so return plain text. Which event is matched, the `state` values and every other text stay unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned stopped-names-check check and the existing test suite offline.
- Add regression coverage in test/stopped-names-check.test.mjs without changing verification rules.
