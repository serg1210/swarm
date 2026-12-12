---
title: Let a maintainer preview adoption from the homepage
outcome: Get the correct local discovery command from a GitHub repository URL
feature: Add my repository
size: S
status: blocked
paths: ["site/index.html", "site/adopt.mjs", "test/adopt-page.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/adopt-page.test.mjs"]
---
## Goal

Promote after core/first-on-page and core/adopt-preview. Make it easy for a
maintainer to start from the project page without sending their repository URL
or credentials to the page operator.

## Acceptance

- Add an “Add my repository” disclosure near the first contribution card. Keep
  the contributor action first. Use a labelled input, an accessible inline
  error, selectable text, the existing Copy fallback and keyboard controls.
- Export `adoptCommand(input)` in site/adopt.mjs. Trim surrounding whitespace.
  Accept the same two forms as swarm adopt (owner/name or the exact HTTPS
  github.com URL with optional trailing slash). Match validateRepo from
  src/sponsor.mjs and reject any syntax outside the adopt-preview contract.
  The page ships without src/. Add the module's hash to the site import map.
- Return `npx github:serg1210/swarm adopt owner/name` with the validated owner
  and name and no other options. Return null for invalid input. Show output as
  text. Clear any old command and disable Copy when invalid. Do not generate a
  command from URL parameters, perform a lookup, open an app, persist the input
  or start any work. Avoid form submissions and navigation.
- Explain that local discovery requires an authenticated GitHub CLI, reads public
  data and leaves task publication to the maintainer. Link to the adopting guide.
  Add offline tests. Manually check small screens, tab order and editing after copy.
