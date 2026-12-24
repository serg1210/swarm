---
title: Explain the "rustup could not choose a version of cargo" failure in CI
outcome: A Rust maintainer adopting Swarm can make the CI check find cargo in one step
size: S
status: ready
paths: ["docs/TROUBLESHOOTING.md"]
verify: ["node --test .swarm/projects/core/tasks/docs-rust-toolchain.test.mjs"]
---
## Goal

The first Rust project to adopt Swarm failed its `swarm ci` job with "rustup could not choose a
version of cargo to run, because one wasn't specified explicitly, and no default is configured"
(https://github.com/serg1210/swarm/issues/398). Swarm runs every verify step with a temporary
`HOME` (`scrubbedEnv` in `src/sandbox.mjs`) and keeps `PATH`. The `cargo` on `PATH` is a rustup
shim that reads its default toolchain from `$HOME/.rustup`, so under the temporary `HOME` it has
none.

A workaround was verified on a real pull request job: before the step that runs `swarm ci`, add
the real toolchain directory to the job's path, so `cargo` and `rustc` resolve without the shim:

```sh
echo "$(dirname "$(rustup which cargo)")" >> "$GITHUB_PATH"
```

`docs/TROUBLESHOOTING.md` has one section per message. Add this one. This task documents the CI
case only; it changes no code and does not close the issue.

## Acceptance

- A new section in `docs/TROUBLESHOOTING.md` whose heading quotes the message in backticks, at
  least `rustup could not choose a version of cargo`.
- The section says why it happens (the temporary `HOME`), gives the line above for GitHub Actions
  in a `sh` block, and says that no secret or home directory is passed to the check.
- It says that the sandboxed check on a volunteer's own machine is not covered yet and links to
  issue 398.
- The whole guide stays within 900 words, the limit its delivered check
  `.swarm/projects/core/tasks/docs-troubleshooting.test.mjs` enforces. It has about 755 today.
