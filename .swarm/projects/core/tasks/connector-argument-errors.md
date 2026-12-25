---
title: Tell the agent when it calls a Swarm tool with a wrong argument
outcome: A misspelled or missing connector argument stops the call with a clear message instead of being ignored
feature: Connector
size: S
paths: ["src/mcp.mjs","test/connector-argument-errors.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/connector-argument-errors.test.mjs"]
---
## Goal

Every tool in src/mcp.mjs publishes an `inputSchema` with its arguments, the required ones, and `additionalProperties: false`, but the `tools/call` case in `handle` runs the tool without checking them. An argument the tool does not have is dropped in silence: `swarm_choose` with `{"repo":"acme/app","project":"core"}` answers as if it worked but adds the whole repository, and `swarm_donate` with `{"dryRun":true}` (the argument is `dry_run`) starts a real run that opens a pull request. A missing required argument reaches the tool as `undefined`: `swarm_job` with `{}` answers `No job "undefined".`

Before running a tool, compare the call with that tool's own `inputSchema`. When an argument is not in `properties`, or a `required` one is absent, do not run the tool. Return the usual tool error result (`isError: true`, text starting with `Error: `) that names the tool and each unknown or missing argument. For an unknown argument also list the arguments the tool accepts. An empty string counts as present, because `swarm_write` may write an empty file. Do this once for all tools, from the schemas. Keep value and type checks in the tools as they are, and leave correct calls, `Unknown tool`, and the schemas unchanged.

## Acceptance

- Pass the pinned connector-argument-errors check and the existing test suite offline.
- Add regression coverage in test/connector-argument-errors.test.mjs without changing verification rules.
