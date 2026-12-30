---
title: Keep a computer connected when the browser blocks the first try
outcome: After allowing local network access, the visitor starts the task with one click instead of connecting again
feature: One-click start
status: blocked
deliveredBy: maintainer
size: S
after: ["connect-returns-to-task"]
paths: ["site/join-project.mjs","site/index.html","test/blocked-keeps-connection.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/blocked-keeps-connection.test.mjs"]
---
## Goal

`swarm connect --runner <name>` listens for eight hours, and its `#device=` link works for every task until it stops. When a browser denies the page local network access, `fetch` to the computer fails with a `TypeError`. `pairedLauncher` in site/join-project.mjs reads every `TypeError` as an ended connection and calls `gone()`. The page then forgets the connection, removes "Agree and start this task" and says "This link expired or was already used. Run swarm connect again." Neither is true: the terminal is still listening, and after the visitor allows access there is no button left to press.

For a `#device=` connection, keep the connection after a `TypeError`, so the start button stays and a second click works in the same tab and after a reload. A 410 answer still ends it. For a `#pair=` link nothing changes: it covers one start, so a refused connection still ends it.

When a start on a connected computer (`#device=`) fails and the connection is kept, `work()` in site/index.html must say what to do in both cases: allow local network access for this page and try again, or, if the terminal is closed, run `swarm connect` again. It must not say that the link expired or was used. Keep the message for a computer that is still running a task, and the messages for `#pair=` links. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned blocked-keeps-connection check and the existing test suite offline.
- Add regression coverage in test/blocked-keeps-connection.test.mjs without changing verification rules.
