---
title: Accept clone links ending in .git when suggesting a project
outcome: Pasting https://github.com/acme/app.git into "Suggest a project" finds acme/app
feature: First contribution
size: S
paths: ["site/proposal-repo.mjs","site/index.html","test/proposal-repo-git.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/proposal-repo-git.test.mjs"]
---
## Goal

`proposalRepo` in site/proposal-repo.mjs keeps a trailing `.git`, so a clone link pasted into "Suggest a project" becomes the repository `acme/app.git`. GitHub then reports a different name and the form says the repository moved. `resolveRepo` in src/repo.mjs already drops the suffix. Drop one trailing `.git` from the repository name, with or without `https://github.com/` and with or without a final slash. Keep names that only contain ".git" elsewhere, such as `acme/app.github.io`, and keep lowercasing and the rejection of invalid names unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned proposal-repo-git check and the existing test suite offline.
- Add regression coverage in test/proposal-repo-git.test.mjs without changing verification rules.
