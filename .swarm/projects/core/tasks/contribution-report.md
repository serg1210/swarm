---
title: Sign a contribution report with every submission: model, tools, skills and approach
outcome: Every pull request says exactly which model and setup wrote it, so contributions can be compared and trusted
size: M
paths: ["src/report.mjs", "src/runners/**", "src/worker.mjs", "src/session.mjs", "src/receipt.mjs", "src/board/github.mjs", "src/mcp.mjs", "docs/**", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/contribution-report.test.mjs"]
---
## Goal

To judge a contribution we need to know what produced it. Today the receipt has `runner` and
`model`, but only Claude runs report a model the CLI vouches for: Codex runs say `codex-default`
when no model was passed, and connector runs say `unreported` unless the agent volunteers one.
Nothing records which tools the agent used, which skills, plugins or MCP servers it had loaded,
which prompt it was given, or how it chose to solve the task.

Add a contribution report to every receipt, signed with it, and show it on the pull request.

## Acceptance

- New module `src/report.mjs` with no side effects, exporting:
  - `buildReport({ agent, events, prompt, summary })` returning
    `{ v: 1, model, modelSource, runner, version, effort, tools, loaded, promptSha256, approach }`:
    - `model` and `modelSource`: `"cli"` when the agent CLI's own output named the model (Claude's
      `system`/`init` event, or Codex's output), `"config"` when it was read from the CLI's config,
      `"self-reported"` for connector runs that passed one, else `model: "unknown"` with
      `modelSource: "unknown"`. Never a placeholder such as `codex-default` or `unreported`.
    - `tools`: how often the agent called each tool, from the `tool_use` blocks of `assistant`
      events (`{ Read: 12, Edit: 3 }`), sorted by name. MCP tools (`mcp__…`) count together
      under `mcp`, since their names carry the server's name.
    - `loaded`: `{ skills, plugins, mcpServers }`, how many of each the `init` event lists (0
      when it has none). Only counts: a volunteer's extras can be private, and the report is
      public and signed for good.
    - `promptSha256`: SHA-256 of the prompt Swarm gave the agent, so results can be grouped by
      prompt version.
    - `approach`: the text under a `## Approach` heading in the agent's final summary, up to the
      next heading, trimmed to 1500 characters; `null` when there is none.
  - `codexModel({ events, configToml })` returning `{ model, source }`: the model named in Codex's
    JSON events if any (`source: "cli"`), else the top-level `model = "..."` line of
    `~/.codex/config.toml` (`source: "config"`), else `{ model: "unknown", source: "unknown" }`.
- The worker prompt asks the agent to end its summary with a `## Approach` section: which
  libraries, APIs and patterns it used, why they fit this repository, and what it tested.
- Receipts carry the report as `report`; `docs/receipt.schema.json` describes it. The connector's
  `swarm_begin` asks for `model` and records it as self-reported.
- The pull request body has a short "Contribution report" section: model and its source, CLI
  version, attempts, the top tools used, how many skills, plugins and MCP servers were loaded, and the approach.
