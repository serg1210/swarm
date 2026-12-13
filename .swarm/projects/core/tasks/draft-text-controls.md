---
title: Refuse hidden characters in a drafted task's goal and acceptance
outcome: What a reviewer reads in a drafted task is what the agent receives
feature: First contribution
size: S
paths: ["src/issue-draft.mjs","test/draft-text-controls.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/draft-text-controls.test.mjs"]
---
## Goal

issueDraft already rejects control and format characters in the title and outcome, but copies them from the goal and acceptance items into the task file. A bidi override (U+202E), an isolate (U+2066), a zero-width space or a bell character can make the text an agent follows differ from what a reviewer sees. Reject control and format characters in both. The goal may still contain newlines (LF or CRLF) and tabs. Keep the existing one-line rule for acceptance items and the other validation unchanged.

## Acceptance

- Pass the pinned draft-text-controls check and the existing test suite offline.
- Add regression coverage in test/draft-text-controls.test.mjs without changing verification rules.
