---
title: Refuse a plan-line link that climbs out of the project's repository
outcome: Every link in an accepted plan line opens a page in the project's own repository
feature: Observability
size: S
after: ["plan-line"]
paths: ["src/plan-line.mjs","test/plan-line-own-links.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/plan-line-own-links.test.mjs"]
---
## Goal

`cleanPlanLine` in src/plan-line.mjs stops reading a link at characters such as `;`, `:`, `,`, `'`, `(` or `é`, approves the part before that character and never checks the rest. For the repository `serg1210/swarm` it accepts `See https://github.com/serg1210/swarm;x/../../evil/repo`, which a browser opens as `https://github.com/evil/repo`. Read each link up to the next space or `<`, leave out punctuation that only ends the sentence or closes a bracket or quote, and resolve it with the URL parser, so that `..` and `%2e%2e` are applied. A final `/..` belongs to the link and is not sentence punctuation. Accept the line only if every link resolves to `https://github.com/<repo>` or a page under `https://github.com/<repo>/`. Otherwise return `{ ok: false, line: '' }`. Keep accepting links to the project's own repository, including one in brackets or followed by a comma, semicolon or full stop, and keep every other rule and the returned text unchanged. This is an extra condition: a line that is refused today stays refused, for example one with a second address or an absolute path inside the link, such as `https://github.com/<repo>/issues/1,https://evil.example` or `https://github.com/<repo>/issues/1,/etc/passwd`.

## Acceptance

- Pass the pinned plan-line-own-links check, the pinned plan-line check and the existing test suite offline.
- Add regression coverage in test/plan-line-own-links.test.mjs without changing verification rules.
