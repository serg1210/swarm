---
title: Check a one-line plan before it is published
outcome: A plan line an agent writes can be shown in public without leaking a path, a secret or a foreign link
feature: Observability
size: S
status: ready
paths: ["src/plan-line.mjs", "test/plan-line.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/plan-line.test.mjs"]
---
## Goal

Claims say "Claimed by Swarm worker …" and nothing about intent. Before an agent's one-line plan
can be posted with a claim (`core/plan-line-claim`) or a check-in (`core/auto-presence`), Swarm has
to check that line, because the agent writes it after reading untrusted repository content.

Add the checker only. Nothing calls it yet.

## Acceptance

- New module `src/plan-line.mjs` with no side effects and no imports outside `src/`. It exports
  `cleanPlanLine(text, { repo })`, where `repo` is `"owner/name"`, and returns `{ ok, line }`.
- It accepts one line of plain text of up to 120 characters: `ok` is `true` and `line` is that text.
  A relative path such as `src/util.mjs`, a task ref such as `core/plan-line`, ordinary words that
  contain `sk-` such as `task-log`, and a link to `https://github.com/<repo>` or anything under
  `https://github.com/<repo>/` are plain text.
- It returns `ok: false`, and never throws, for:
  - text that is missing, not a string, blank, longer than 120 characters or on several lines;
  - a URL to any other host or repository, including look-alikes such as
    `https://github.com.evil.io/<repo>` and `https://github.com/<repo>-evil`;
  - Markdown or HTML: a link or image, backticks, `**bold**`, `__bold__`, `~~struck~~`, a leading
    `#`, `>` or list marker, any tag, any comment and so any `<!-- swarm:` marker;
  - a home-directory or absolute path: `~/…`, `$HOME/…`, `/etc/…`, `/Users/…`, `C:\…`;
  - a secret shape: `ghp_`, `github_pat_`, `sk-` followed by a key, `AKIA`, a private-key header,
    or a long base64 or hex run. Reuse `kindsIn` from `src/secrets.mjs` where it fits. The pinned
    test uses runs of 40 or more characters as "long" and words of up to 25 letters as ordinary;
    pick a threshold between them.
- Add regression coverage in `test/plan-line.test.mjs`, with a red-team list of at least 50 bad
  lines, none of which passes. Build secret-shaped strings at run time, for example
  `'ghp_' + 'a1B2c3D4'.repeat(5)`: Swarm refuses a change whose added lines contain a credential.
