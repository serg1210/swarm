---
title: Say which tasks people built, not just the group name
outcome: The Builders tab says "alice shipped 12 tasks in …" instead of "alice shipped first contribution"
feature: Project page
size: S
after: ["search-every-word"]
paths: ["site/story.mjs","site/index.html","test/story-count-tasks.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/story-count-tasks.test.mjs"]
---
## Goal

`whoBuildsWhat` in site/story.mjs writes the lines at the top of a project's Builders tab. It merges all tasks that share a `feature` label into one line and then uses the label as if it were the thing built. On the live board, where dozens of tasks carry the label "First contribution", the tab reads "alice shipped first contribution", "alice has an open PR for first contribution" and "alice's agent is working on observability". A newcomer cannot tell what was made or how much.

For a line about a `feature` group, count the different tasks in it (two people on the same task are one task):

- One task: name that task, exactly as a task without a `feature` is named today: `alice shipped "Cars grip at 200 km/h"`, `alice has an open PR for "Brake curves"`, `alice's agent is working on "Brake curves"`.
- Several tasks: give the count and the label as the maintainer wrote it, in quotes: `alice shipped 3 tasks in "Car physics"`, `alice and bob shipped 3 tasks in "Car physics"`, `alice has open PRs for 2 tasks in "Car physics"`, `alice's agent is working on 2 tasks in "Car physics"`.

Lines about two or more people working on the same feature right now keep their wording ("serg1210's agent is working on car physics together with dani's agent"), because an existing test fixes it. Keep the lines for tasks without a `feature`, the returned `state`, `what` and `people` fields, the grouping, the order and the six-line limit unchanged. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned story-count-tasks check and the existing test suite offline.
- Add regression coverage in test/story-count-tasks.test.mjs without changing verification rules.
