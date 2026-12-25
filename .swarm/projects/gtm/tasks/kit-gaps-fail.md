---
title: Fail the asset check when part of the launch kit goes unchecked
outcome: The gate stops copy the checks never read, and channels that reviewers have no rubric for
feature: Copy checks
size: M
paths: ["gtm/verify.mjs","gtm/test/kit-gaps-fail.test.mjs"]
verify: ["node --test .swarm/projects/gtm/tasks/kit-gaps-fail.test.mjs"]
---
## Goal

gtm/verify.mjs reads only `*.md` files in gtm/assets and never looks at gtm/rubrics, so it reports success for a kit with holes. Today all of these exit 0: an asset saved as `post.txt` or `NEWS.MD` full of banned phrases, which is skipped without a word; a channel in gtm/channels with no gtm/rubrics/<channel-id>.md; a rubric whose channel does not exist; and an empty or missing gtm/assets, which prints "0/0 assets pass".

Print one line starting with `FAIL` for each of these gaps, and exit 1:

- a file anywhere under gtm/assets whose name does not end in lowercase `.md`: name the file. Ignore files whose name starts with a dot.
- a channel with no rubric: name the missing rubric file, for example `rubrics/faq.md`.
- a `.md` file in gtm/rubrics that matches no channel id: name the file.
- no `.md` asset at all.

A channel that no asset uses yet is normal while its copy task is open. Print a line that names the channel id and says it has no asset, but do not start it with `FAIL` and do not let it change the exit code.

Keep the existing `ok` and `FAIL` lines for assets, the "N/N assets pass" summary (which counts assets only), and exit code 0 for the kit as it is now. Change no asset, channel, rubric or other check.

## Acceptance

- Pass the pinned kit-gaps-fail check, `node --test gtm/test/*.test.mjs` and `node gtm/verify.mjs` offline.
- Add regression coverage in gtm/test/kit-gaps-fail.test.mjs without changing existing tests. Test on a copy of gtm in the system's temporary directory.
