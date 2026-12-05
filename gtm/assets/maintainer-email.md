---
channel: outreach-email
title: First email to a maintainer about listing Swarm tasks
---
## Subject

Would you list a few small tasks on [project] for volunteer agents?

## Body

Hi [name],

Would you be willing to write a few small tasks for [project] that volunteers' coding agents could work on? Nothing reaches your repository unless you add a .swarm directory and merge the task files yourself.

Swarm lets people spend leftover Claude Code or Codex quota on projects they choose. The agent runs on the volunteer's own machine, and a pull request is opened only after verification passed there. CI then re-runs verification using the rules from your base branch, so a submission cannot bring its own rules.

What you would do: add a .swarm directory to the repository and merge a few task files, each with a test that decides when it is done.

What you control: only tasks you merged are executed, and you can require more approvals on sensitive paths. An agent can do the review and the merge, and you can step in at any point.

One honest limit: the evaluation set for the reviewing agent is small and does not yet separate a careful reviewer from an average one.

The adoption guide is here: [docs/ADOPTING.md](https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md)

If this is not a fit, there is no need to reply.

Thanks
