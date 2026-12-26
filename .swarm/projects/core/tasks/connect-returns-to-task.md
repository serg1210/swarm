---
title: Return to the chosen task after connecting a computer
outcome: The link that swarm connect prints opens on the task the visitor chose, with its start button showing
feature: One-click start
size: M
paths: ["site/join-resume.mjs","site/index.html","test/connect-returns-to-task.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/connect-returns-to-task.test.mjs"]
---
## Goal

A visitor chooses a task on the project page, and its Contribute panel asks them to run `swarm connect --runner <name>` and open the private link it prints. That link is `?runner=<name>#device=…` and names no task, so the script in site/index.html opens the plain homepage: no panel, no start button and no sign that the computer is connected. The visitor has to find the project and the task again, and the project's Contribute button may offer a different task.

Remember the last task the Contribute panel showed while no computer was connected for it, in the browser's `localStorage`, because the link opens in another tab. Store its repository and reference only, never the private part of the link, and ignore it after 24 hours. When the page is opened by a `#device=` link and the address names no task, open that project's Contribute panel on the remembered task. The panel then shows "Agree and start this task" as it does today for a connected computer, and nothing starts without that click. If the task was taken in the meantime, the panel's current message about it is enough. Forget the task once a start has been delivered to the computer.

Read and check the saved value in site/join-resume.mjs. A damaged value, a project that is no longer listed or blocked storage must leave the page as it is today. An ordinary visit, a `?task=` link and a `#pair=` link keep their current behaviour. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned connect-returns-to-task check and the existing test suite offline.
- Add regression coverage in test/connect-returns-to-task.test.mjs without changing verification rules.
