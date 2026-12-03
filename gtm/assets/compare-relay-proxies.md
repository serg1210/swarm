---
channel: comparison
title: Swarm and subscription relay proxies
---

# Swarm and subscription relay proxies

## Summary

When people hear "use spare subscription quota", some picture a relay proxy: a service that collects
several people's subscription logins and exposes them as one shared API that anyone with a key can
call. Swarm is a different kind of tool.

With Swarm, the agent runs on the volunteer's own machine, through the official Claude Code or Codex
CLI, under the volunteer's own login. Swarm never reads, stores or transmits subscription credentials
or tokens; it only starts the unmodified official CLI. There is no Swarm server and no peer-to-peer
network: coordination is git and GitHub pull requests.

What comes out is also different. A relay hands back model responses to whatever prompt it receives.
Swarm is three steps: install the plugin, choose a project, and leftover quota does tasks that
project's maintainers wrote. The output is a pull request.

## Where it is stronger

A relay proxy gives interactive, general-purpose access to a model. You can send it any prompt, from
any program that speaks its API, and get an answer back in seconds. It can sit behind a chat client,
an editor plugin or a script you wrote yourself. If what you want is a model to talk to, a relay does
that and Swarm does not.

Swarm only runs tasks that maintainers wrote and merged into their own repository, and it only returns
pull requests. You cannot ask it a question, point it at your private code, or use it as a backend for
another tool. Only repositories whose maintainers added a .swarm directory receive work, and only tasks
the maintainers merged are executed. That is a narrow scope by design, and for many uses it is simply
the wrong tool.

## Where Swarm is stronger

**Credentials stay put.** A relay works by having logins handed to it. Swarm never reads, stores or
transmits subscription credentials or tokens. Each volunteer's agent runs under that volunteer's own
login on their own machine.

**The terms question is simpler.** Running the official CLI on your own machine under your own login
is permitted today. Providers can change plan terms, and Swarm is not affiliated with Anthropic or
OpenAI.

**Volunteers decide where their quota goes.** Volunteers choose which projects their quota goes to.
Nobody can send a volunteer's agent a task; only maintainers of a chosen project can, by merging a
task file. By default Swarm leaves 20% of the weekly and five-hour windows untouched and caps each
agent run at $3 API-equivalent.

**The agent is boxed in.** With the Claude runner the agent has no shell, no web access and no MCP
servers; it can only read and edit files in a fresh clone. Verify commands run in an OS sandbox with
no network, a scrubbed environment and no view of the home directory.

**The work is checkable.** A pull request is opened only after verification passed on the volunteer's
machine. Every submission carries an ed25519-signed receipt recording task, base commit, tree hash,
agent, usage and verify results. CI re-runs verification using the rules from the base branch, so a
submission cannot bring its own rules, and merging needs an independent signed review from a
different worker than the submitter.

## Which one fits

If you want a model on tap for your own prompts, Swarm is not that. If you have subscription quota
left over at the end of a window and want it to go toward open-source projects you pick, without
handing your login to anyone, that is what Swarm is for.
