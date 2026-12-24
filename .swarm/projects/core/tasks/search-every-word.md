---
title: Find projects that match every search word
outcome: Searching "swarm screenshots" finds the Swarm project with a screenshots task
feature: First contribution
size: S
paths: ["site/search.mjs","site/index.html","test/search-every-word.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/search-every-word.test.mjs"]
---
## Goal

The project search on the page uses the plain-text match in site/search.mjs whenever the fuzzy search module does not load, and site/vendor/fuse.mjs is not shipped. That match needs the whole query to appear as typed in one field, so "swarm screenshots" (project name plus task title) and "improve  screenshots" (two spaces) find nothing. Split the query on whitespace and show a project when every word appears, ignoring case, in at least one of its fields. Keep the fields searched, the count and "No matching projects" text, the suggestion heading and the fuzzy path unchanged. Update the module's `?v=` hash in site/index.html.

## Acceptance

- Pass the pinned search-every-word check and the existing test suite offline.
- Add regression coverage in test/search-every-word.test.mjs without changing verification rules.
