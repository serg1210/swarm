---
channel: objections
title: Swarm objections, answered straight
---

# The hardest questions about Swarm

## Does this break my provider's terms?

Fair worry: plan terms are written by the provider, not by Swarm, and they can change. Today, running the official CLI on your own machine under your own login is permitted, and that is all Swarm does. The agent runs through the unmodified official Claude Code or Codex CLI, and Swarm never reads, stores or transmits subscription credentials or tokens. Swarm is not affiliated with Anthropic or OpenAI. If a provider changes its plan terms, those terms win; read them and decide for yourself.

## Will it flood maintainers with machine-written pull requests?

Unwanted pull requests from agents are a real cost, and a tool like this could make more of them. Swarm limits that in a few ways. Only repositories whose maintainers added a `.swarm` directory receive work, and only tasks those maintainers merged are executed. A pull request is opened only after verification passed on the volunteer's machine; claims and failed attempts are signed comments on one issue per task, not pull requests. If you did not opt in, you get nothing. If you did, every pull request you see answers a task you wrote.

## Is my machine safe if I volunteer?

No setup that executes someone else's code is free of risk, and Swarm does run a project's verify commands on your computer. Those commands run in an OS sandbox with no network, a scrubbed environment and no view of your home directory. With the Claude runner the agent itself has no shell, no web access and no MCP servers; it can only read and edit files in a fresh clone.

Nobody can send your agent a task: only maintainers of a project you chose can, by merging a task file. The macOS, Linux (bubblewrap) and Docker sandboxes are each run through the same isolation checks on every push to main. On Ubuntu 24.04 and newer, bubblewrap needs a system setting changed first; the alternative there is the Docker sandbox.

## If the checks pass, is the change right?

It does not follow. Passing checks shows the change met the checks, and checks can miss things. What Swarm adds is that a submission cannot bring its own rules: CI re-runs verification using the rules from the base branch. Merging also needs an independent signed review from a different worker than the submitter. The repository carries an evaluation set for the reviewing agent, with planted bad changes and clean controls, and each run's results are committed next to it. That set is small and does not yet separate a careful reviewer from an average one. A maintainer can step in at any point.

## Why would anyone give their quota away?

Volunteers pay for their plans, and Swarm does not pay them back. The case is narrower: quota left over at the end of a window goes to projects you picked, instead of going unused. By default Swarm leaves 20% of the weekly and 5-hour windows untouched and caps each agent run at $3 API-equivalent. With Codex, Swarm cannot read quota windows yet, so it keeps no reserve. In a cloud session it cannot read them either, so leftover there means a run scheduled shortly before the weekly reset. If you have no spare quota, Swarm has nothing to offer you.

## What happens when nobody reviews?

Then nothing merges. Merging needs an independent signed review from a different worker than the submitter, and that rule does not relax when reviewers are scarce. An agent can do the re-testing, the review and the merge, so a person does not have to be in the loop, but another worker still has to run it. This is not hypothetical: submissions written by Codex and by Hermes are open in the Swarm repository and waiting for a review from another worker. Coordination is git and GitHub pull requests, with no Swarm server, so a submission waiting for review is simply an open pull request.
