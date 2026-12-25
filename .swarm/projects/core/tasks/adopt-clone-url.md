---
title: Accept a GitHub clone URL in swarm adopt
outcome: A maintainer can paste the address from the GitHub Code button and get the adoption preview
feature: Adoption
size: S
paths: ["src/adopt.mjs","test/adopt-clone-url.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/adopt-clone-url.test.mjs"]
---
## Goal

GitHub's Code button copies addresses such as `https://github.com/acme/widgets.git`. repository in src/adopt.mjs, which reads the argument of `swarm adopt`, keeps the ending and returns "acme/widgets.git". No repository has that name, so the preview fails with an error about the repository or a rename instead of showing the issues of acme/widgets. Remove one `.git` ending from the repository name, both for a `https://github.com/` URL and for the `owner/name` form, before the name is validated. A name that is empty without the ending, such as `acme/.git`, must be refused. Keep dots elsewhere in the name (`acme/widgets.js`, `acme/my.github.io`), upper and lower case, the optional slash at the end of a URL, and the refusal of every other address: another host, a port, a dot segment, an issue page or a query string.

## Acceptance

- Pass the pinned adopt-clone-url check and the existing test suite offline.
- Add regression coverage in test/adopt-clone-url.test.mjs without changing verification rules.
