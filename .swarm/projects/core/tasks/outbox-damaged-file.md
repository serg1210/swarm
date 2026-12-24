---
title: Skip a damaged held-work file instead of failing
outcome: swarm doctor, the run briefing and swarm_status still work when one held-work file is damaged
feature: First contribution
size: S
paths: ["src/outbox.mjs","test/outbox-damaged-file.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/outbox-damaged-file.test.mjs"]
---
## Goal

`held` in src/outbox.mjs reads every `.json` file in `~/.swarm/outbox` with `readJson`, which throws on a file that is not valid JSON. A run stopped while writing one leaves such a file, and then `swarm doctor`, the run briefing and the `swarm_status` connector tool all fail with "Cannot read …/outbox/x.json: Unexpected end of JSON input". Make `held` skip a file it cannot parse and still return every readable entry. Leave the damaged file on disk, and keep the behaviour for a missing outbox directory and for files that do not end in `.json` unchanged.

## Acceptance

- Pass the pinned outbox-damaged-file check and the existing test suite offline.
- Add regression coverage in test/outbox-damaged-file.test.mjs without changing verification rules.
