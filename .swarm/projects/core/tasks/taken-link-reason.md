---
title: Tell visitors why the task they were sent is not available
outcome: A shared link to a busy or finished task shows its title and what happened to it
feature: Project page
size: S
after: ["discovery-label-words","forecast-within-hour"]
paths: ["site/first.mjs","site/index.html","test/taken-link-reason.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/taken-link-reason.test.mjs"]
---
## Goal

Volunteers invite each other with links such as `?task=core/badge`. `firstCard` in site/first.mjs draws the card for that link. If someone's agent is already working on the task, the card only says "The linked task is missing or no longer open.", so the visitor learns neither which task it was nor that it is in good hands. If the task has a pull request, the card shows the title but only "core/badge is no longer open.", without saying whether it was finished.

When the linked task is in the project's list but not open, always show its title as the heading and its repository and reference, as the pull request card does today, followed by the reason for its `state`:

- `w`: "is no longer open. Someone's AI is working on it now."
- `q`: "is no longer open. It is claimed, with no recent signal."
- `r`: "is no longer open. A pull request for it is open."
- `m`: "is no longer open. It is already done."
- `u`: "is not confirmed as available right now." (not "no longer open")
- anything else: "is no longer open."

Keep the "View PR" and "Checks" links for a finished or submitted task with a pull request, and keep "Find another task". When no other task is open either, keep today's offers to review a change or find a fix below the new text. Escape the title as elsewhere in the file. Links to tasks that are not in the list, invalid links and open tasks keep their current cards, and a card for a task that is not open must never contain a command to start it. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned taken-link-reason check and the existing test suite offline.
- Add regression coverage in test/taken-link-reason.test.mjs without changing verification rules.
