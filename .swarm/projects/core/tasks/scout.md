---
title: Scout for proven open-source code before writing any
outcome: Agents start from the best existing code on GitHub instead of writing auth, parsers or clients from scratch
size: L
paths: ["src/scout.mjs", "src/worker.mjs", "src/runners/**", "src/practices.mjs", "src/report.mjs", "src/lint.mjs", "src/task-template.mjs", "src/mcp.mjs", "src/board/github.mjs", "docs/**", "test/**"]
dependencies: false
status: draft
---
## Status

Suggested task, not ready to run. To make it ready: write the protected test
`.swarm/projects/core/tasks/scout.test.mjs` from the Acceptance list, add
`verify: ["node --test .swarm/projects/core/tasks/scout.test.mjs"]` and remove `status: draft`.

## Goal

Today every Swarm task starts from a blank page. The coding agent runs with no network and no web
search, so it cannot know that the auth system, rate limiter or CSV parser it is about to write
already exists as a well-tested, widely used library or repo. It writes its own. The result is
more code to review, more bugs, and work below the state of the art.

Add a scout step that runs before coding. The scout searches GitHub and package registries for
code that already solves the task, or parts of it. Swarm vets what it finds, pins it, and hands it
to the coding agent as read-only reference. The coding agent then starts from the best available
code: it adds it as a dependency, adapts it with attribution, or explains why none of it fits.

Example: a task says "add login to the dashboard". The scout finds the two or three most used,
maintained auth libraries for this stack. Swarm checks their licenses, activity and advisories,
and the coding agent builds on the top pick instead of writing session handling by hand.

## How it works

1. **Scout** (network on, repository read-only). A separate agent run gets the task, the project's
   manifest files (`package.json`, `pyproject.toml` and so on) and its `LICENSE`. It may use web
   search and fetch. It cannot write to the clone. It ends with a JSON scout report: for each part
   of the task it judged worth reusing, up to three candidates with repository URL, package name if
   any, the files or modules that matter, and one line on why it fits. "Nothing worth reusing" is a
   valid report.
2. **Vet** (Swarm code, no agent). Swarm checks every candidate against GitHub and registry data
   and drops or flags those that fail. Surviving candidates are pinned to a commit SHA.
3. **Snapshot**. Swarm copies the relevant files of each surviving candidate, at the pinned SHA,
   into `.swarm/scout/<task>/<owner>__<repo>/`. That folder is outside the task's editable paths
   and is never committed.
4. **Code** (network off, as today). The coding agent's prompt gets a short "Prior art" section:
   the vetted candidates, why each fits, and where its snapshot is. It must either reuse one or
   say why not.

## Acceptance

- New module `src/scout.mjs` with no side effects, exporting:
  - `parseScoutReport(text)` returning `{ needs: [{ need, candidates: [{ repo, package, ecosystem,
    files, why }] }] }`. It rejects anything that is not this shape, any URL that is not
    `https://github.com/<owner>/<repo>`, and more than three candidates per need.
  - `vetCandidates({ candidates, metadata, projectLicense, now })`, where `metadata` is plain data
    (stars, archived, last push, license SPDX id, default branch SHA, open security advisories,
    registry downloads and deprecation), so the function makes no network calls. Returns each
    candidate with `verdict` (`ok`, `flag` or `drop`) and `reasons`:
    - `drop` `license-incompatible`: no license, or a license the project cannot take (for example
      GPL code into an MIT project). Use a small explicit compatibility table, not guesswork.
    - `drop` `archived` or `deprecated`.
    - `drop` `critical-advisory`: an open critical or high advisory affects the pinned version.
    - `flag` `inactive`: no push in the last 12 months before `now`.
    - `flag` `low-adoption`: under 100 stars and under 1,000 weekly downloads.
    Results are ranked: `ok` before `flag`, then by adoption.
  - `licenseCompatible(projectSpdx, candidateSpdx)` returning `true`, `false` or `"unknown"`.
    `"unknown"` counts as `drop`.
- New task frontmatter key `scout`: `true`, `false` or `auto` (default). `auto` scouts tasks of size
  M and L whose paths include source code, and skips S tasks and docs-only tasks. `swarm lint`
  accepts the key and `swarm new-task` prints it.
- Task frontmatter key `dependencies` gains the value `scout`: new dependencies are allowed only if
  they are `ok` candidates from this task's vetted scout report. The `unexpected-dependency`
  practice check uses this.
- The worker runs the scout step, vets, snapshots and only then starts the coding agent. Scouting
  failures (no network, API limits) are reported and coding goes ahead without prior art; they
  never block the task.
- The coding prompt gets the "Prior art" section and the rule: reuse a vetted candidate as a
  dependency, or copy and adapt its code with attribution, or explain under `## Approach` why
  none fits. Copied code keeps its license header and gets a line in `NOTICE` (created if missing)
  naming the repository, the pinned SHA and the license.
- New practice check `fail` `unattributed-copy`: a changed file shares 20 or more consecutive lines
  with a snapshot file, and `NOTICE` has no entry for that repository.
- The scout report and vetting results are stored in the receipt under `scout` (described in
  `docs/receipt.schema.json`), and the pull request body gets a short "Prior art" section: what
  was found, what was reused and how, and what was rejected and why.
- The contribution report (`src/report.mjs`) records whether the agent reused prior art:
  `reused: "dependency" | "adapted" | "none"`.
- Connector mode: `swarm_begin` returns the vetted candidates and snapshot paths, and
  `swarm_read` can read the snapshot folder.
- `docs/` explains the scout step for maintainers, including how to turn it off per task.

## Security requirements

- The scout reads untrusted web pages. Its report is data: Swarm parses it with
  `parseScoutReport` and uses nothing else from the scout run. Free-text fields (`why`, `need`)
  are trimmed to 300 characters and shown to the coding agent as quoted data, not instructions.
- The scout cannot write to the clone, run project code or install anything.
- Snapshots are fetched by Swarm, not the agent, from `codeload.github.com` at the pinned SHA only.
  Limits: 50 files and 2 MB per candidate. Symlinks, binaries and files outside the listed paths
  are skipped. Nothing in a snapshot is executed.
- The snapshot folder is never committed and never matches the task's editable paths, even if a
  task's `paths` glob would match it.
- All git calls use `git` from `src/verify.mjs`.

## Out of scope

- Scouting outside GitHub (GitLab, Bitbucket) and private repositories.
- Ranking candidates by code quality beyond the signals above.
