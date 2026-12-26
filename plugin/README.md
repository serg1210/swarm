# Swarm plugin

Install the plugin, choose an open-source project, and the Claude quota you were not going to use
is spent doing tasks that project's maintainers wrote.

## Install

In Claude Code:

```
/plugin install swarm --marketplace serg1210/swarm
```

In the Claude desktop app or claude.ai: Customize > Plugins > Add > Add marketplace, enter
`serg1210/swarm`, then install Swarm.

## Use it

1. Say "set up Swarm". Claude shows the projects that opted in and you choose one.
2. Claude offers to schedule the leftover run: on your computer, or in the cloud so it runs with
   your laptop closed.
3. Each run does one task: it claims it, writes the change, runs the project's checks, and opens
   a pull request under your GitHub account. Say "donate quota with Swarm" to run one now.
4. To move faster while you watch, ask for several: "do four Swarm tasks in parallel". Claude then
   plans a wave of tasks that share no file and gives each to one worker, four at a time unless
   you name a number, six at most. Claude also offers this when you say you want the project to
   move faster, and starts nothing until you pick it. A boost can run the same way: "put $20 on
   Swarm core, four tasks at once" shares the one amount among the tasks. A scheduled run always
   does one task.

The skill carries its own copy of the Swarm CLI, so it works in Claude Code on your computer and
in Claude Code cloud sessions and scheduled tasks. The plugin also adds a local connector, which
is what submits work from Cowork sessions that run on your computer. Chat alone cannot run it.

## See the project in Claude

Ask “Show my Swarm project” or “What am I helping ship?” An interactive host shows
a board in the conversation. Watch the current task move through checks and submission,
select any square to read the task, and switch between the whole project, its current
milestone and your own work. A purple square means the change is in review. Green means
it reached the project ledger. The board never starts another task.

The local connector supplies the inline view on hosts with MCP Apps support. Other
sessions can show an HTML snapshot or a short text summary. During a run the board
checks local progress every 15 seconds. Refresh checks GitHub after the run. Scheduled
reports keep to the link or a single reason nothing was submitted.

## Data

Swarm reads public repositories of the projects you chose and writes to GitHub as you: signed
claim comments on task issues, and pull requests from your account or fork. On your computer it
uses your `gh` login; in a cloud session it uses that session's GitHub connection. It sends
nothing to any Swarm server; there is none. It never reads subscription credentials.

Source: https://github.com/serg1210/swarm
