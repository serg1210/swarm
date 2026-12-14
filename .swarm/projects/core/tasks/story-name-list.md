---
title: Join names with "and" in who builds what
outcome: Lines about open PRs and shipped work read as a sentence when several people are named
feature: First contribution
size: S
paths: ["site/story.mjs","site/index.html","test/story-name-list.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/story-name-list.test.mjs"]
---
## Goal

whoBuildsWhat in site/story.mjs joins the people behind open PRs and shipped work with commas only, so two open PRs for the same task read 'alice, bob have open PRs for "Write the glossary"' and three receipts read 'alice, bob, carol shipped "Write the glossary"'. Join the last name with "and", as the working lines already do: 'alice and bob have open PRs for …' and 'alice, bob and carol shipped …'. Keep the one-person lines ('alice shipped …'), the working-agent lines ('alice's agent is working on … together with bob's agent'), the grouping, ordering and six-line limit unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned story-name-list check and the existing test suite offline.
- Add regression coverage in test/story-name-list.test.mjs without changing verification rules.
