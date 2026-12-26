# Troubleshooting

When a run stops, it prints one line. This page lists the lines people hit most, what each one
means and what to do. Start with `swarm doctor`: it checks the tools, the login, the sandbox and
whether a finished task could be submitted, and prints one line per check.

Can't install anything, or stuck on setup? You can still help from a phone or a browser. Open
[the help page](https://serg1210.github.io/swarm/#help) and choose **Test on my device**. The
check needs no sign-in, and its results stay on your device unless you choose to share them.
If the task you were sent has been taken, run `swarm first` for a fresh preview of an open task.
Opening a public GitHub report about a problem needs a GitHub login.

## `No sandbox available`

**What happened:** Swarm refused to run a project's verify commands, so no task was started.

**Why:** Verify commands run code an agent just wrote. That code is untrusted, so Swarm runs it
with no network, no view of your home directory and writes limited to the work directory. It
picks the sandbox itself: `sandbox-exec` on macOS, bubblewrap (`bwrap`) on Linux, or Docker when
the project names a sandbox image. This message means none of those was found.

**Fix:** On Linux, install bubblewrap so that `bwrap` is on your `PATH`. Docker is only used for
projects that name a sandbox image. The message also offers `--unsafe-no-sandbox`, which runs
the verify commands with no sandbox at all. That removes the protection described above; it is a
security decision and yours to make.

## `bubblewrap is installed but cannot build a sandbox`

**What happened:** `bwrap` was found, but Swarm's test run of it failed. The reason bubblewrap
gave is printed in brackets after the message.

**Why:** Being installed is not enough. On Ubuntu 24.04 and newer, AppArmor stops ordinary users
from creating the user namespaces bubblewrap needs.

**Fix:** Two options.

- Allow unprivileged user namespaces system-wide:
  `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. This is a system security
  setting that affects every program on the machine, not only Swarm. Whether to change it is
  your call.
- Use Docker instead with `--sandbox docker`, for projects that name a sandbox image.

## `is not open`

**What happened:** You asked for one task with `--task`, and the run ended with
`Task <project/task> is not open` without claiming anything.

**Why:** Only tasks in the state `open` can be started. The task you named exists in another
state: `done` (a submission was already merged), `claimed` (enough workers already hold it),
`stuck` (rejected too many times), `unpublished`, or not marked ready by the maintainers.

**Fix:** Run `swarm tasks` to list the tasks and their states, then pick an open one, or run
`swarm run` without `--task` and let Swarm choose one. Without `--task`, the matching message is
`No open tasks`, which means there is nothing to do right now.

## `the change is empty`

**What happened:** The agent finished, but the work directory had no changed files. It appears
as `Policy: the change is empty`, or in the list after
`The change breaks the contribution policy:`.

**Why:** Before running any verify step, Swarm checks the change against the contribution
policy. A change with no files fails that check first: the agent wrote nothing into the task's
clone.

**Fix:** Nothing on your machine needs fixing. In `swarm run`, the message is passed back to the
agent and it tries again while attempts remain. If the task still fails, the claim is released
so someone else can take it, and the line `Work directory kept for inspection:` shows where to
look. If your own agent writes the change through the connector or a shell, write the files
inside the directory Swarm gave you before finishing.

## `gh logged in`

**What happened:** `swarm doctor` printed `✗ gh logged in  needed for GitHub-hosted projects`.

**Why:** The check fails when the `gh` command is not found, or when `gh auth status` exits with
an error. Swarm claims tasks and opens pull requests under your own GitHub identity, and on your
computer `gh` supplies that credential, so Swarm never handles a token. Without a login, a run
ends with one line and starts no task.

**Fix:** Install the `gh` CLI from https://cli.github.com, run `gh auth login`, then confirm
with `gh auth status` and run `swarm doctor` again. In a Claude Code cloud session this line is
replaced by `gh installed`: GitHub access there comes from the session's connection, for the
repositories attached to it, and no login is needed.

## `rustup could not choose a version of cargo`

**What happened:** In a Rust project, the `swarm ci` job on GitHub Actions stopped at a verify
step that runs `cargo`.

**Why:** Swarm runs verify steps with a temporary `HOME` and keeps `PATH`. The `cargo` that rustup
puts on `PATH` looks up its default toolchain in `$HOME/.rustup`, and the temporary `HOME` has none.

**Fix:** In the workflow, add this line as its own step before the one that runs `swarm ci`:

```sh
echo "$(dirname "$(rustup which cargo)")" >> "$GITHUB_PATH"
```

`cargo` and `rustc` then run straight from the toolchain. Only `PATH` changes: no secret or home
directory is passed to the check.

This covers CI only. The sandboxed check on a volunteer's own machine is not covered yet; see
[issue 398](https://github.com/serg1210/swarm/issues/398).
