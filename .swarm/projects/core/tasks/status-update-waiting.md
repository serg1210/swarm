---
title: Tell a running connector's user that an update waits for a restart
outcome: An agent asked "are we up to date?" can name the version that is running and the newer one that needs a restart
feature: Trusted delivery
size: S
after: ["connector-argument-errors"]
paths: ["src/mcp.mjs","src/update.mjs","test/status-update-waiting.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/status-update-waiting.test.mjs"]
---
## Goal

A connector (`swarm mcp`) runs as long as the app that started it. Swarm copies a newer release to
`~/.swarm/releases` during a run, but only the next start uses it. Until then `swarm_status` in
`src/mcp.mjs` reports `"version": "1.0.0"` and nothing about the 1.1.0 already on the machine, so an
agent asked to update tells its user that all is current, or that the update is done.

When the next start would run a newer version than this process does, add this to the
`swarm_status` result:

`"updateWaiting": { "version": "1.1.0", "note": "..." }`

The note is short, names both versions and contains the word "restart". Decide with
`pickEntry()` in `src/update.mjs`, the choice the launcher itself makes, as it would be made by a fresh
start: `pickEntry()` returns the running copy when `SWARM_RUNNING_RELEASE` is set, which it is in a
process that already runs a staged release, and such a process can fall behind too. Look on every
call, not once at start. Name `updateWaiting` in the tool's description.

Leave the field out when nothing newer is staged, after the restart, with `SWARM_NO_AUTO_UPDATE=1`, with
`"autoUpdate": false` in `~/.swarm/config.json`, and in a development checkout (a `.git` folder next to
the copy that runs).

What must not change: `version` stays the version that is running, `installedPluginVersion` and
`skillUpdate` stay as they are, and nothing is downloaded, installed or restarted by this.

## Acceptance

- Pass the pinned status-update-waiting check and the existing test suite offline.
- Add regression coverage in test/status-update-waiting.test.mjs without changing verification rules.
