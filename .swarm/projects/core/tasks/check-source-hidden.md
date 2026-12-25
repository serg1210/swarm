---
title: Refuse invisible characters in a proposed acceptance test
outcome: A maintainer sees every character of the check that will judge a volunteer's work
feature: Issue intake
size: S
paths: ["src/issue-draft.mjs","test/check-source-hidden.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/check-source-hidden.test.mjs"]
---
## Goal

The proposed acceptance test travels through issueDraft in src/issue-draft.mjs as `testSource`, and only a blank one is refused. Source code with a bidi override (U+202E), a zero-width space (U+200B) or an escape byte (U+001B) comes back unchanged and is committed as the pinned check, so the code a maintainer approves can differ from the code Node runs. The function's text fields (goal, acceptance) are already guarded by `rejectHidden` in the same module. Apply that helper to `testSource` as well and throw an error that names `testSource`. Newlines (LF or CRLF) and tabs stay legal. A test may still spell such a character as a visible escape, for example `\u202e` inside a string. Return accepted source byte for byte, and leave every other validation as it is.

## Acceptance

- Pass the pinned check-source-hidden check and the existing test suite offline.
- Add regression coverage in test/check-source-hidden.test.mjs without changing verification rules.
