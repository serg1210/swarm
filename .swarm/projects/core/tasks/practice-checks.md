---
title: Check every submission against good practice: dependencies, tests and size
outcome: Unvetted, outdated or deprecated packages and untested changes are caught before a human looks
size: M
paths: ["src/practices.mjs", "src/verify.mjs", "src/worker.mjs", "src/project.mjs", "src/cli.mjs", "docs/**", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/practice-checks.test.mjs"]
---
## Goal

Whether a contribution uses current, well-chosen tools can be partly checked by machine. The agent
works with no network, so it cannot look up what is latest; Swarm can, on the GitHub runner that
verifies every pull request. The prompt already says "do not add dependencies unless the task says
so", but nothing enforces it.

Add practice checks that run on every submission, and report their findings with it.

## Acceptance

- A task may allow new dependencies with the frontmatter key `dependencies`: `true` for any, or a
  list of package names. Without it, none are allowed.
- New module `src/practices.mjs` with no side effects, exporting:
  - `dependencyChanges({ before, after })`, where each side maps file paths to file text. It reads
    `package.json` files (`dependencies`, `devDependencies`, `peerDependencies`,
    `optionalDependencies`) and returns `[{ ecosystem: "npm", file, name, kind, from, to }]` with
    `kind` one of `added`, `changed`, `removed`, sorted by file then name. Other manifests
    (`requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`) are reported with
    `ecosystem` set and `kind: "touched"` so a human looks.
  - `checkPractices({ changes, files, task, registry, now })` returning `{ findings }`, each
    `{ level, code, message }` with `level` one of `fail`, `warn`, `info`:
    - `fail` `unexpected-dependency`: a dependency added that the task does not allow.
    - `fail` `deprecated-dependency`: the registry marks the added or changed version deprecated.
    - `warn` `outdated-dependency`: the added or changed version is a lower major than the
      registry's latest.
    - `warn` `stale-dependency`: its latest version was published more than two years before `now`.
    - `warn` `untested-change`: files outside test folders changed, but no test file
      (`test/`, `tests/`, `__tests__/`, `*.test.*`, `*.spec.*`) did.
    - `info` `registry-unchecked`: a change whose ecosystem or package the registry data lacks.
    `registry` is plain data, `{ npm: { <name>: { latest, deprecated: { <version>: message },
    published: { <version>: ISO date } } } }`, so the function makes no network calls.
- Swarm runs the checks after verification; a `fail` finding fails the submission like a failed
  verify step, with the message shown to the agent for its next attempt; the findings are added
  to the pull request as a short section.
- New command `swarm practices --base <sha> [--head <sha>] [--json]` runs the checks on a range of
  commits, fetching npm registry data for the changed packages (with no network, it reports them
  as `registry-unchecked`). It exits non-zero on any `fail` finding. A maintainer adds it to the
  `swarm-verify` workflow, which runs on GitHub with network; agents cannot change workflows.
- The worker prompt tells the agent the dependency rule for this task.

## Security requirements (from the review of the first attempt)

- `swarm practices` takes the project and task from the signed receipt (`checkSubmission(...)`),
  as `swarm ci` does, never from a `Swarm-Task:` line in a commit message: a worker writes their
  own commit messages and could name a laxer task.
- A dependency whose spec changes to an alias (`npm:other@1`), a git or http URL, or a `file:` or
  `link:` path is reported as `added` (so the task's allow rule applies to it, as to a new
  dependency), and the registry lookup uses the package that would actually be installed.
  Entries in `overrides` (at any depth) and `resolutions` are dependency changes too.
- Every git call in the practice checks uses `git` from `src/verify.mjs`, the wrapper that turns
  hooks off.
- Report a failed practice check with `report('failed', …)` like the other checks in
  `src/worker.mjs`.

## Security requirements (from the review of the second attempt)

- Compare `dependencies`, `devDependencies`, `optionalDependencies` and `peerDependencies` each on
  their own. npm lets a later section override an earlier one, so keeping `"a": "^1"` in
  `dependencies` and adding `"a": "npm:other@1"` in `devDependencies` is a change to report.
- Classify specs the way npm does (`npm-package-arg`). Besides `file:` and `link:`, a spec is a
  local path when it starts with `.`, `/`, `\`, `~/` or a drive letter (`C:\x`), contains a
  slash or backslash that is not a GitHub `user/repo`, or ends in `.tgz`, `.tar` or `.tar.gz`.
  A `workspace:` spec is not a registry version. All of these are reported as `added`.
- Strip a leading byte-order mark before parsing a manifest, as npm does. A manifest that still
  does not parse is a failed check, never an empty one.
- The documented CI step runs the practice checks only for Swarm submissions (`[swarm]` titles),
  as `swarm ci` does, so pull requests from people are not failed by the two-commit rule.
