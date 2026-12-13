---
title: Show each release’s stage and where to try it
outcome: Game and app projects say what stage each version reaches and where to try it
feature: "Ship day"
status: blocked
deliveredBy: maintainer
size: S
paths: ["src/lint.mjs", "src/milestones.mjs", "site/project-list.mjs", "site/index.html", "docs/ADOPTING.md", "test/**"]
verify: ["node --test .swarm/projects/core/tasks/stage-and-demo.test.mjs"]
---
## Goal

A game's players think in stages: playable, vertical slice, alpha, beta, 1.0. A version that
says "Alpha: playable start to finish" and links to a build people can open is a clearer win
than a percentage. Let a milestone name its stage and a demo link, and show both. See
`docs/RELEASES.md`, "Build projects and quest projects".

## Acceptance

- A milestone in `project.json` may set `stage`, one of `playable`, `vertical-slice`, `alpha`,
  `beta` or `1.0`, and `demo`, an `https://` address. `lintRepo` reports any other stage as
  `milestone "<id>": stage must be one of playable, vertical-slice, alpha, beta, 1.0` and any
  other demo as `milestone "<id>": demo must be an https:// address`.
- `milestoneProgress` in `src/milestones.mjs` returns `stage` and `demo` for each milestone,
  `null` when not set.
- `site/project-list.mjs` (the module the page renders; `site/cards.mjs` is no longer shown), in
  the version list of a project's layers, shows the stage as a small label before the version title
  (`Alpha`, `Beta`, `1.0`, `Playable`, `Vertical slice`) and, when `demo` is set, a `Try it`
  link to it with `rel="noopener"`. Values are HTML-escaped. Update the module's import-map hash
  in `site/index.html`.
- Document both fields in `docs/ADOPTING.md`, one sentence each.
- Add unit tests under `test/`.
