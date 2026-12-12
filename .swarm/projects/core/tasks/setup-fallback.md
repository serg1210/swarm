---
title: Give a stuck newcomer a browser alternative
outcome: Someone blocked by setup can still help from their phone
feature: First contribution
size: S
starterHours: 24
paths: ["docs/TROUBLESHOOTING.md"]
verify: ["node --test .swarm/projects/core/tasks/setup-fallback.test.mjs"]
---
## Goal

Help people who cannot install software or see that their task has been taken. Give them a safe next action in plain language.

## Acceptance

- Before the first troubleshooting section, link to the official #help page. Name the Test on my device button, explain that no sign-in is needed for the check and that results stay local unless shared.
- Mention how to get a fresh preview with `swarm first` when the original task is gone. Explain that opening a public GitHub report requires a login.
- Keep the guide under 900 words and run the existing docs-troubleshooting acceptance tests.
