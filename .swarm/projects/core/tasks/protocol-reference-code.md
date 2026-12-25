---
title: Recognise SWARM.md when a project writes it as code
outcome: A repository that already points agents to `SWARM.md` no longer gets a second "Start here" issue
feature: Protocol guide
size: S
paths: ["src/protocol.mjs","test/protocol-reference-code.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/protocol-reference-code.test.mjs"]
---
## Goal

`hasProtocolReference` in src/protocol.mjs decides whether a repository's own instructions already point agents to the Swarm protocol. If not, Swarm opens a public "Start here" issue and adds the notice to claims. The file name counts only when a space, `/`, `(` or the start of the line comes before it and a space, `)`, `#` or the end of the line comes after it. The usual ways to write a file name in Markdown are missed: with an AGENTS.md or README.md that says "Read `SWARM.md` before coding." in code marks, "Read SWARM.md." with a full stop, or "Start with **SWARM.md**, then pick a task.", it returns `false` and the project gets the duplicate notice.

Accept `SWARM.md` and `swarm-protocol.md` in any letter case when punctuation surrounds the name: code marks, quotes, brackets, asterisks for emphasis, and a following comma, colon, semicolon or full stop. The name must still be the whole file name: `myswarm.md`, `docker-swarm.md`, `swarm.mdx` and `swarm.md.bak` do not count, and neither does a name with an underscore right before or after it. Every text that counts today must keep counting, and the files searched, the pinned commit and the error for an unreadable base stay unchanged.

## Acceptance

- Pass the pinned protocol-reference-code check and the existing test suite offline.
- Add regression coverage in test/protocol-reference-code.test.mjs without changing verification rules.
