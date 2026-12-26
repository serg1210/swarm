---
title: Name the problem when a device check fails
outcome: A failed device check says "Join buttons do not fit on this screen", not "Join buttons fit on this screen"
feature: Project page
size: S
after: ["forecast-within-hour"]
paths: ["site/help.mjs","site/index.html","test/check-says-problem.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/check-says-problem.test.mjs"]
---
## Goal

Invited friends open `#help` on the project page and press "Test on my device". `checkBoard` in site/help.mjs gives each check a label that describes success, and the page prints that label even when the check fails. After a failed layout check the list shows "×  Join buttons fit on this screen", and "Copy my result" sends "My Swarm check failed. Join buttons fit on this screen (narrow layout)." Both say the opposite of what happened.

When a check fails, use a sentence that states the problem, both in the on-page list built by `setupHelp` and in the `summary` returned by `reportLinks` (which becomes the shared result):

- "Shared links open the right task" becomes "Shared links open the wrong task"
- "Taken tasks stop accepting volunteers" becomes "Taken tasks still accept volunteers"
- "Returned tasks become available again" becomes "Returned tasks stay unavailable"
- "Join buttons fit on this screen" becomes "Join buttons do not fit on this screen"

The shared result then reads "My Swarm check failed. Join buttons do not fit on this screen (narrow layout)." Keep each result's `label` and `pass`, the labels of passed checks, the "✓" and "×" marks, and the GitHub report's title, search link and body, so that new reports still match existing ones. Leave the `?v=` versions in site/index.html alone: the deploy writes them.

## Acceptance

- Pass the pinned check-says-problem check and the existing test suite offline.
- Add regression coverage in test/check-says-problem.test.mjs without changing verification rules.
