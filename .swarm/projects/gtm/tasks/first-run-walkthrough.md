---
title: Walk a new volunteer through their first task
outcome: An invited volunteer knows what a first run costs, what becomes public and what to do if it stops
feature: Launch kit
size: M
paths: ["gtm/assets/first-run.md","gtm/channels/first-run.json","gtm/rubrics/first-run.md"]
verify: ["node --test .swarm/projects/gtm/tasks/first-run-walkthrough.test.mjs"]
---
## Goal

docs/LAUNCH.md needs four of five invited volunteers to preview a task without help, but the launch kit has a pitch and an email for maintainers and nothing that takes a volunteer through a run. Write the page an organizer sends a volunteer after they say yes: gtm/assets/first-run.md, with the channel and rubric it is checked against.

**Reader:** a developer with spare Claude Code or Codex quota who agreed to try Swarm once and has not installed anything. **The one action:** preview a task, then start that one task.

**The asset.** Frontmatter `channel: first-run` and a `title`, 250 to 500 words, with these `##` sections in this order:

1. **Before you start:** the tools needed (Node, Git, the GitHub CLI, and Claude Code or Codex), and the sandbox a Linux user has to choose (bubblewrap or Docker).
2. **Preview one task:** `npx github:serg1210/swarm first` in a code block, and what the preview does not do.
3. **Start it:** run the exact start command the preview printed. Do not write out a start command, its `--start` option, a task name or a commit. Say that it makes one attempt and spends the reader's own quota, and that with Claude Code Swarm keeps a 20% reserve by default. Say that no check can promise the task fits in the quota that is left.
4. **What becomes public:** the claim, the pull request, and that they appear under the reader's own GitHub account. "Start it" must point here, so nobody starts before reading it.
5. **If it stops:** the usual reasons (the task was taken, the quota check failed, the sandbox is missing, a check did not pass), that stopping is a normal result, and a link to the pilot report form, https://github.com/serg1210/swarm/issues/new?template=pilot-report.yml.

Do not ask the reader to schedule runs, pick more projects or invite others. Name only `swarm` commands that the README's Commands table lists.

**The channel.** gtm/channels/first-run.json has the same keys as the other channels, with `id` "first-run", `minWords` 250, `maxWords` 500 and the five sections in `requiredHeadings`.

**The rubric.** gtm/rubrics/first-run.md has the three sections of the other rubrics: `## Reader` (2 to 4 sentences), `## Criteria` (5 to 8 lines starting `- [ ] `, at least one about stating limits and one about the reader being able to act) and `## Automatic reject` (2 to 4 bullets).

Statements about Swarm must come from gtm/facts.json, and statements about what the commands need and do from docs/FIRST-CONTRIBUTION.md and the top of README.md. Where those disagree, leave the statement out. They disagree about the reserve with Codex, so say nothing about a reserve for Codex. Write no digits except those in facts.json. Change no existing file.

## Acceptance

- Pass the pinned first-run-walkthrough check, `node --test gtm/test/*.test.mjs` and `node gtm/verify.mjs` offline.
- A reader who stops after any section has started nothing they were not told about.
