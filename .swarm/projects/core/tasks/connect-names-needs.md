---
title: Name the tools and sign-in commands beside the connect command
outcome: A first-time visitor can install and sign in to everything before running swarm connect, not one error at a time
feature: One-click start
status: blocked
deliveredBy: maintainer
size: S
after: ["unavailable-not-empty"]
paths: ["site/project-list.mjs","site/index.html","test/connect-names-needs.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/connect-names-needs.test.mjs"]
---
## Goal

The Contribute panel (`join` in site/project-list.mjs) gives a new visitor the command `npx github:serg1210/swarm connect --runner <name>` with the instruction "Sign in to GitHub CLI and your AI on a computer." It names no version, no tool to install and no sign-in command, and its "Setup help" link leads to a different route, the Claude plugin. So a stranger meets the requirements one at a time in the terminal: `npx` is missing without Node, then "Install and sign in to codex first.", then "Run `codex login`", then the same for `gh`, with a new run of the command each time.

In the "Connect your computer" section, above the command, say what that command needs, for the AI selected in the panel:

- Node 20 or later, git, and the GitHub CLI with a link to https://cli.github.com
- the selected AI by its name in `runnerLabels`; for Codex also the oldest version Swarm accepts, 0.131.0
- the two sign-in commands, each in a `<code>` element: `gh auth login`, and `claude auth login`, `codex login` or `opencode auth login` for the selected AI only

Keep the rest of the instruction, with its current wording from "open the private link it prints" to "Allow local network access if prompted." Keep the command, the consent text, the start button of a connected computer and all other tabs unchanged. A panel that shows no connect command (unavailable data, a task that is taken, a run in progress) must not show the new text either. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned connect-names-needs check and the existing test suite offline.
- Add regression coverage in test/connect-names-needs.test.mjs without changing verification rules.
