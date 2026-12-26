---
title: Wait and retry when GitHub is briefly unavailable
outcome: One dropped answer from GitHub no longer strands a claimed task or holds back finished work
feature: Effective loop
size: M
paths: ["src/board/github.mjs","test/github-retry.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/github-retry.test.mjs"]
---
## Goal

`GitHubBoard.api()` in `src/board/github.mjs` makes one attempt per call. When GitHub answers one
read with 502 just after `claim()` posted its comment, `claim()` throws, no release is written, and the
task stays claimed by nobody for 90 minutes. With many agents on one account GitHub also answers
"You have exceeded a secondary rate limit" (HTTP 403 or 429): `release()` swallows that, so the
task stays taken, and `submit()` fails, so verified work is held on the volunteer's machine.
Repeat a failed call in `api()`, up to three more times, in exactly two cases:

- The error text contains "secondary rate limit": GitHub refused the call and did nothing, so any
  method may be repeated. Wait 20, 40, then 60 seconds, and print one `warn()` line before each wait.
- The method is `GET` and the error is HTTP 500, 502, 503 or 504. Wait 1, 2, then 4 seconds.

Make each wait as `await this.wait(ms)`, a new method of the board that waits that many
milliseconds, so tests can replace it. When the tries run out, throw the last error unchanged.

What must not change: a `POST`, `PATCH`, `PUT` or `DELETE` that failed with a 5xx is never sent again
by `api()`, since GitHub may already have done it. Every other error, including "API rate limit
exceeded" (the hourly limit) and 401, 403, 404 and 422, is thrown at once. `progress()` sends each
of its calls, its reads included, once and never waits. Arguments and return values of `api()` stay
valid for its callers, and which claim wins, the comment texts and the signed markers stay the same.

## Acceptance

- Pass the pinned github-retry check and the existing test suite offline.
- Add regression coverage in test/github-retry.test.mjs without changing verification rules.
