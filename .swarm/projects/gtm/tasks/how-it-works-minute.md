---
title: Explain how Swarm works in one minute
outcome: Someone who has just heard of Swarm can follow one task from maintainer to merge in a minute
feature: Launch kit
size: S
paths: ["gtm/assets/how-it-works.md","gtm/channels/explainer.json","gtm/rubrics/explainer.md"]
verify: ["node --test .swarm/projects/gtm/tasks/how-it-works-minute.test.mjs"]
---
## Goal

The launch kit has long answers (FAQ, objections, fact sheet) and one blurb written for editors, but nothing that shows a newcomer how a single task travels from maintainer to merge. Write that explainer as gtm/assets/how-it-works.md, and add the channel and rubric it is checked against.

**Reader:** a developer who has just heard the name in a talk, a video or a thread. **The one action:** run the free preview, `npx github:serg1210/swarm first`.

**The asset.** Frontmatter `channel: explainer` and a `title`. 80 to 170 words, so it can be read aloud in a minute. Speak to the reader as "you" and follow one task in order: a maintainer writes and merges it; the reader's own agent does it on the reader's own machine; the checks run in a sandbox; a signed receipt goes into the pull request; a different worker does the review before it merges. State one real limit, for example that passing checks does not prove a change is correct. End with the preview command in a code block, exactly once, as the only command and the last thing on the page.

**The channel.** gtm/channels/explainer.json has the same keys as the other channels, with `id` "explainer" and `maxWords` of 170 or less.

**The rubric.** gtm/rubrics/explainer.md has the three sections of the other rubrics: `## Reader` (2 to 4 sentences), `## Criteria` (5 to 8 lines starting `- [ ] `, at least one about stating a limit and one about the reader being able to act) and `## Automatic reject` (2 to 4 bullets).

Every factual statement must come from gtm/facts.json. The one exception is what the preview command does, which must match docs/FIRST-CONTRIBUTION.md and the top of README.md. Write no digits except those in facts.json, so say "a minute" in words. Do not write it as a forum post: Hacker News asks that posts are written by people. Change no existing file.

## Acceptance

- Pass the pinned how-it-works-minute check, `node --test gtm/test/*.test.mjs` and `node gtm/verify.mjs` offline.
- Read aloud at a normal pace, the page takes about a minute and leaves one thing to do.
