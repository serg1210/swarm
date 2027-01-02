# Security

A volunteer runs code that an agent wrote. A maintainer receives pull requests from strangers'
machines. This page says what stands between each of them and harm, and where that stops.
[ARCHITECTURE.md](ARCHITECTURE.md) has the design behind it.

## What Swarm protects against

**For the volunteer**

- **Only maintainers can give your agent work.** Task files and manifests merged to the default
  branch are the only things turned into a prompt or a command. Issues and comments from
  strangers never are, and free-text notes from another volunteer's agent are never put into
  your agent's prompt.
- **The agent works in a fresh clone** under `~/.swarm/work`, never in your own repositories.
  - *Claude runner:* five tools (`Read`, `Edit`, `Write`, `Glob`, `Grep`) in `--restricted` mode.
    No shell, no web access, no MCP servers, no hooks. It cannot run code.
  - *Codex runner:* Codex reads and edits through a shell, inside Codex's own sandbox with a
    permission profile: in your home directory it reads only the work directory, a private temp
    directory for the run and the Node installation; it cannot read `/tmp`, your own temp folders
    or global `npmrc` files; it writes only those two directories (not the clone's `.git`), and has
    no network. It gets only the environment variables a shell, Node and Codex's sign-in need.
    Web search is disabled.
  - A clone with a tracked symlink that points outside it is refused before any agent runs.
  - *Connector (`swarm mcp`):* your own agent writes the change through Swarm's file tools. Every
    path is resolved inside the clone: no absolute paths, no `..`, no `.git`, no symlink that
    leaves it.
- **Verify commands run in a sandbox**, because they execute what the agent just wrote. Swarm
  runs them, not the agent, with the environment replaced by a minimal one (`PATH`, a throwaway
  `HOME`, `TMPDIR`, `CI=1`).
  - *seatbelt (macOS):* no network except loopback, writes only to the work directory and a
    private temp directory, no reads under your home directory except the work directory and the
    Node installation.
  - *bubblewrap (Linux):* read-only root, an empty tmpfs over your home directory, the work
    directory bound read-write, no network.
  - *Docker:* `--network none`, all capabilities dropped, only the work directory mounted.
  - With no sandbox available, Swarm refuses to run verify commands unless you pass
    `--unsafe-no-sandbox`.
- **Your credentials are not read.** Swarm starts the unmodified official CLI and reads its JSON
  output.

**For the maintainer**

- **Nothing from the volunteer's machine is trusted.** A receipt is signed with the worker's
  ed25519 key and names the task, base commit, tree hash and verify results. CI recomputes the
  tree and diff hashes from git and rejects a bad signature, extra commits, or a task that does
  not exist at the base.
- **Rules and verifier come from the base branch.** CI re-runs the policy check and verify steps
  with the Swarm code and project manifest from the base commit, so a pull request cannot bring
  its own verifier, lower its own review quorum, or loosen its own rules.
- **Some files a contribution may never change**, whatever a manifest says: project manifests,
  task files and the acceptance tests pinned next to them, `.github/**`, receipts, reviews,
  `.git/**` and `.gitmodules`. A project adds its own with `protect`. Symlinks and submodules
  are refused, and a task can restrict a change to specific paths.
- **A worker cannot approve its own work.** Reviews are signed, tied to the exact work commit,
  and counted only from keys other than the submitter's. Any valid rejection blocks the merge.

## What it does not protect against

- **Prompt injection against the reviewing agent.** The reviewer reads a stranger's diff. It is
  told to treat it as data and has read-only tools, but nothing enforces that a model ignores
  text written to persuade it. A crafted change could win an approval it should not get.
- **A wrong change that passes.** Passing checks and a review do not prove a change is correct.
  Tests cover what their author thought of. In this project's own evaluation the reviewer was
  least reliable on a sandbox change, which is why those paths need two approvals.
- **Your own agent working over a shell.** In a cloud session the agent edits the clone with its
  own tools and nothing confines it; the policy check at `finish` is the only thing that catches
  a change outside the task. Verify steps there run in the session's VM with that environment's
  network access, not with the network off.
- **Codex running code.** The Codex runner has a shell. The prompt tells it not to run the
  project's code; only Codex's own sandbox enforces anything.
- **One person with several keys.** A worker identity is a local key, and a signature shows which
  key signed, not who holds it. Two keys can submit and approve. Someone can also keep
  re-claiming a task to block it.
- **A malicious or careless maintainer.** Volunteers trust merged task files and verify commands.
  A manifest can turn network on for its verify steps (`sandbox.network`).
- **Sandbox escapes.** The sandboxes rely on `sandbox-exec`, bubblewrap and Docker. A flaw in
  those, or in the image a project names, is outside Swarm. Docker sets memory and process
  limits; the other two set none.
- **Self-reported fields.** The model named in a receipt is whatever the worker says.

**Updates come from this repository.** The plugin runs the newest release it finds in its synced
mirror of `serg1210/swarm` (the release snapshot under `plugin/skills/swarm/scripts/swarm` on the
default branch), so it trusts that repository's maintainers the same way installing the plugin from
its marketplace does. Releases are cut on purpose, not on every merge, and contributions can never
change them: every project in this repository protects `plugin/**`. To pin the installed version, set
`"autoUpdate": false` in `~/.swarm/config.json`.

## Private activity pilot

The experimental activity client and single-writer store are disabled by default.
They have no public endpoint or production credential issuer. The trusted host
must receive explicit consent and supply an independently pinned HTTPS origin
and a short-lived pilot credential. Never use a GitHub token as the pilot
credential. Keep the endpoint, grant and credentials outside task-controlled
settings. Redirects and ambient credentials are disabled. Closing the client
cancels pending requests and automatic renewals. Server-side revocation must
take effect in the grant verifier, including on retries.

For each write the trusted service resolves the authenticated GitHub login,
repository, project, session, optional task and claim, expiry and approved
check names. It accepts only the Swarm core journal fields. Public rows
contain an opaque session ID, task metadata if present, optional role, provider,
phase, attempt, timestamps, sequence, optional step and approved check, plus
the authenticated login and project cursor. No prompt, private path, access
token or arbitrary note belongs in a row. Roles never grant privileges.

This is a local rehearsal. Public deployment still requires a trusted issuer,
a host that limits request size and unauthenticated traffic, scheduled expiry,
reviewed retention and consent disclosures, and separate read and write controls.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository (Security > Advisories > Report a
vulnerability). Do not open a public issue or pull request for it.
