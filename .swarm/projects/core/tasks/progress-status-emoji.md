---
title: Keep emoji whole in shortened progress lines
outcome: A long progress line is shortened without leaving half an emoji before the "…"
feature: First contribution
size: S
paths: ["src/progress.mjs","test/progress-status-emoji.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/progress-status-emoji.test.mjs"]
---
## Goal

`progressStatus` in src/progress.mjs shortens a status over 80 characters with `slice`, which counts UTF-16 units. When the cut falls inside an emoji, for example in a long verify step name, the line published in the task's progress comment ends in half an emoji (an invalid character) before "…". Shorten without splitting a surrogate pair: drop a trailing lone high surrogate, as `inviteMessage` in src/invite.mjs does. Keep the 80-character limit, the "…" and every short status unchanged.

## Acceptance

- Pass the pinned progress-status-emoji check and the existing test suite offline.
- Add regression coverage in test/progress-status-emoji.test.mjs without changing verification rules.
