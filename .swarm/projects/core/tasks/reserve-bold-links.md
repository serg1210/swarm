---
title: Recognize bold issue links in pull requests
outcome: A run does not draft a task for an issue that an open pull request already says it fixes
feature: Task queue
size: S
paths: ["src/refill-queue.mjs","test/reserve-bold-links.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/reserve-bold-links.test.mjs"]
---
## Goal

sourceIssues in src/refill-queue.mjs returns the issue numbers that open pull requests already work on, so that a run does not draft a second task for them. reserveLinkedWork finds "Fixes #12" in a pull request body, but finds nothing when asterisks for bold or italic text touch the keyword or the link: "Fixes **#12**", "**Fixes** #12", "**Fixes:** #12" and "**Fixes**: #12" all return an empty list, and the issue is offered for drafting again. Treat asterisks around a keyword or a link as if they were not there, also with a full issue URL, in a list such as "Fixes **#12**, **#13** and **#14**", and for a line that holds only bold links. Keep everything else: a bold link in a sentence without a keyword ("**#12** was an example", "See **#12**") reserves nothing, links to other repositories reserve nothing, and plain references work as before.

## Acceptance

- Pass the pinned reserve-bold-links check and the existing test suite offline.
- Add regression coverage in test/reserve-bold-links.test.mjs without changing verification rules.
