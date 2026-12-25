---
title: Check pnpm overrides for unapproved dependencies
outcome: A contribution cannot redirect a package through pnpm settings without the practice checks saying so
feature: Security
size: S
paths: ["src/practices.mjs","test/practices-pnpm-overrides.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/practices-pnpm-overrides.test.mjs"]
---
## Goal

`dependencyChanges` in src/practices.mjs reads `dependencies`, `devDependencies`, `optionalDependencies`, `peerDependencies`, `overrides` and `resolutions` from a package.json, but not `pnpm.overrides`. A change that adds `"pnpm": { "overrides": { "lodash": "https://pkg.example/lodash.tgz" } }` returns no changes and no finding, while the same entry under `overrides` fails with `unexpected-dependency`. Treat the entries of `pnpm.overrides` like those of `overrides`. A pnpm key can name a version (`lodash@^4.17.0`, `lodash@>=4 <5`) and a parent (`express@4>lodash`, `@acme/app>@acme/lib`): report the package being replaced, which is the one after the parent separator. That separator is a `>` with no space, `|` or `@` directly before it, so the `>` in `>=4` is not one.

Newer pnpm versions read the same overrides from `pnpm-workspace.yaml`. Treat a file with that name as a manifest and report a change to it as `touched` with the ecosystem `pnpm`, as `pyproject.toml` and `go.mod` are handled now: an `info` finding that asks for a review. Do not parse the YAML.

Other settings under `pnpm`, and the results for every section and manifest already read, stay unchanged. An override map that is not an object of strings is reported as `invalid`, as it is for `overrides`.

## Acceptance

- Pass the pinned practices-pnpm-overrides check and the existing test suite offline.
- Add regression coverage in test/practices-pnpm-overrides.test.mjs without changing verification rules.
