# Public launch evidence

**Decision on December 12, 2026 — hold the public rollout.** The first read found five tasks in one repository. The next read found three. A working preview says nothing yet about a stranger's ability to finish unaided.

## What was measured

| Check | Result | Evidence boundary |
| --- | --- | --- |
| Homepage deployment | [Pages run](https://github.com/serg1210/swarm/actions/runs/49038722252) passed at `3730b39`. The public HTML and this commit had the same SHA-256, `d5ace0a641317760a207e7a729615b4f7b05944f566b57f4c274ab246dbb3fe9`. | Covers [#142](https://github.com/serg1210/swarm/pull/142) and [#143](https://github.com/serg1210/swarm/pull/143) only. |
| Launch contracts | 0/19 on the original page branch, 19/19 on this implementation. | The existing [#146 tests](https://github.com/serg1210/swarm/tree/4d374cda0b8ab952961a1a9d653030ddac5706cb/.swarm/projects/core/tasks) were staged unchanged in a scratch checkout. The baseline lacked the modules. These are interface checks. |
| Live task inventory | 5 of 20 initially, then 3 of 20. One repository, no unreadable boards, no eligible issue suggestions. | `supply --json` queried the opted-in boards. `pilot --json` independently returned the same five task references. No reservations. |
| GitHub previews | 5 of 5 returned the named task, size S, editable paths, checks `unit-tests` and `task-1`, network off, and an exact start command bound to `3730b399f91a875ce0c934050a5a5890e4f8ab3a`. | Read-only previews. No claims, paid agent runs, fork writes, or human results. |
| Local launch | Both runner choices passed HTTP loopback. Two concurrent clicks produced one callback. Wrong origin, credential, repository, task, runner, replay and expired link did not start work. | Real local HTTP, inert callback. Browser permission prompts, actual CLI sign-in and agent completion remain untested. |
| Board integration | The actual page module handled an edited progress message, release, check-in removal, conditional refresh, stale comments with fresh PRs, consent, and same-number PRs in two repositories. | Scripted DOM and GitHub fixtures. External credit was isolated from the local receipt. No external pilot repository is in the registry. |
| Board recovery | Two idle tabs used nine GitHub pages in 45 simulated minutes. A manual refresh used the final three pages, found three check-ins under one login and replaced the PR list. Both tabs dropped unconfirmed activity. The shared feed still updated during backoff. | Local page module with a simulated clock, storage, lock and GitHub responses. Live deployment and real browser behavior still need verification. |
| Human pilot | [Recruitment issue](https://github.com/serg1210/swarm/issues/127) had zero comments at inspection. No verified trial results were available. | Do not count automated tests or earlier project receipts as pilot users. |

Live previews covered [phone invite](https://github.com/serg1210/swarm/issues/157), [pilot links](https://github.com/serg1210/swarm/issues/158), [pilot referrals](https://github.com/serg1210/swarm/issues/159), [proposal guide](https://github.com/serg1210/swarm/issues/160) and [setup fallback](https://github.com/serg1210/swarm/issues/161). On the second read, [a PR for the proposal guide](https://github.com/serg1210/swarm/pull/165) and [a claim on setup fallback](https://github.com/serg1210/swarm/issues/161#issuecomment-7661965909) had removed two offers. This left three ready tasks and a shortfall of 17. Neither event establishes a new volunteer conversion.

## Reproduce

Run from the repository root with Node 22. The board tests use local fixtures. The pairing check needs loopback. The final three commands require GitHub access. Substitute any currently available task if the example has been taken.

```sh
node --test test/board-outage.test.mjs test/presence.test.mjs
node scripts/eval-board.mjs
node scripts/eval-pairing.mjs
node --test test/*.test.mjs gtm/test/*.test.mjs
node bin/swarm.mjs lint
node gtm/verify.mjs
node bin/swarm.mjs supply --json
node bin/swarm.mjs pilot --repo serg1210/swarm --json
node bin/swarm.mjs first --repo serg1210/swarm --task core/phone-invite --json
```

To rerun the protected checks without changing the checkout, fetch the [backlog](https://github.com/serg1210/swarm/pull/146) commit first.

```sh
set -eu
dir=$(mktemp -d)
cp -R src site "$dir/"
git archive 4d374cda0b8ab952961a1a9d653030ddac5706cb .swarm/projects/core/tasks | tar -xf - -C "$dir"
cd "$dir"
set --
for name in join-launch join-confirm join-resume target-links target-command target-activity catalog-entries catalog-snapshot catalog-tasks activity-budget activity-source starter-count starter-spread starter-replenish publish-catalog route-project join-project refresh-board refill-queue
do
  set -- "$@" ".swarm/projects/core/tasks/$name.test.mjs"
done
node --test "$@"
```

## Remaining proof

1. Deploy [#145](https://github.com/serg1210/swarm/pull/145) or an equivalent feed. Confirm both timestamps in the deployed `data.json` advance on a real check-in and PR change. Exercise an outage in two tabs, then confirm stale agents disappear, the rolling budget holds and new data restores the board. The fallback allows 12 pages per browser per hour across tabs. Without locks or working storage the page relies on Pages.
2. Add an opted-in external repository, verify a real fork PR and confirm credit stays in that repository. Reach 20 distinct claimable starters across at least two repositories. Track live supply again immediately before recruiting.
3. Run [the five-person pilot](LAUNCH.md) with a reviewer. Require at least four unaided previews and three independently verified PRs. Record time to first verified PR and actual referral completions. Check desktop permissions, denied local access, phone handoff and expired selections on real devices.

## Maintaining the queue

The reviewed `src/registry.json` is the authority. Add a repository, project ID and name through a PR only after the maintainer opts in. The repository should commit a public `.swarm/site-data.json` to its default branch. A minimal example follows.

```json
{"projects":[{"id":"core","tasks":[{"ref":"core/guide","title":"Improve the guide","size":"S","state":"open"}]}]}
```

Rebuild with `node bin/swarm.mjs site-data --out site/data.json`. The loader checks public GitHub identity and reads bounded JSON. Remote work is summarized as text and never executed during publication. Missing data leaves an unavailable row. Removing approval removes the listing on the next build. External activity is checked when selected. Repository-qualified links preserve task identity, never credentials. Only local signed receipts contribute to the local leaderboard.

Run `swarm supply` for preview commands and possible issue links. Inspect each issue and check for duplicates and linked PRs. Use `swarm import-issue` to draft a narrow change, set editable paths and a reproducible check, then submit the task for review. After merge and `swarm sync`, rerun `swarm supply`. Suggestions and drafts do not count. If nothing is ready, review a change or propose one bug fix, test or refactor.
