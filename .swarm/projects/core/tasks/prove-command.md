---
title: Add `swarm prove` to check a task before publishing it
outcome: A maintainer proves with one command that a task's check fails today and that a trial fix makes it pass
feature: Task proof
size: S
after: ["prove-task","docs-readme-commands"]
paths: ["src/cli.mjs","docs/PROJECT-GUIDE.md","README.md","test/prove-command.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/prove-command.test.mjs"]
---
## Goal

src/prove.mjs can already prove a task in a temporary copy (`proveTask`, `renderProof`), but no command reaches it. Add `swarm prove <project/task> [--patch <file>] [--json]` to src/cli.mjs, as one new entry in `commands` that only passes its arguments on. Import src/prove.mjs inside that entry, as the `mcp` command does with its module, because other open tasks change the import list:

- Prove the task in the current directory. Read `--patch` relative to that directory.
- Choose the sandbox as `swarm verify` does: `pickSandbox` with the task's project, `--sandbox` and `--unsafe-no-sandbox`.
- Print `renderProof(result)`. With `--json`, print the result object as one JSON document on stdout and nothing else there.
- Exit 0 when `result.proven` is true and 1 when it is not. Without exactly one task, fail with a usage line that names `swarm prove <project/task>`.

Add the command to the help text beside `swarm lint` and `swarm new-task`, a row to the Commands table in README.md, and to "Prove the check can fail" in docs/PROJECT-GUIDE.md one or two sentences on running it with and without `--patch`. Keep the existing example there. Change no other command, and leave src/prove.mjs as it is.

## Acceptance

- Pass the pinned prove-command check and the existing test suite offline.
- Add regression coverage in test/prove-command.test.mjs without changing verification rules.
