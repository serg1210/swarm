# Public launch

**Release goal**

A maintainer can propose a repository, see the saved request and find the approved project on the board. A volunteer can choose one task from that project, start it and follow the resulting pull request.

This is the next Swarm core milestone after **First contribution**. It does not change the plugin version. The starting point is the [deployed revision](https://github.com/serg1210/swarm/commit/86121951cac15b8c20c6ecfb608e53a20ea32f4c) checked on December 12, 2026. Keep existing GitHub reads, signed history and verification working.

## Release backlog

| Problem at the audit | How to tell the fix shipped | Integration task |
| --- | --- | --- |
| **Project submission**. A pasted URL only produces an adoption command. | A visitor can submit the proposal through GitHub without opening a terminal. The site explains which step publishes it. | [`submit-project`](../.swarm/projects/core/tasks/submit-project.md) |
| **Saved proposals**. There is no record the site can retrieve. | After submission, a second browser finds the same issue number and status. A retry links to the existing record. | [`track-project`](../.swarm/projects/core/tasks/track-project.md) |
| **Approved listings**. Adding an external registry entry changes the CLI list alone. | The next Pages deployment includes the approved project exactly once, without copying its manifest into Swarm. | [`publish-catalog`](../.swarm/projects/core/tasks/publish-catalog.md) |
| **External repositories**. Website commands always send work to serg1210/swarm. | A volunteer selects an external task and the matching repository receives the claim, PR and credit. | [`route-project`](../.swarm/projects/core/tasks/route-project.md) |
| **One-click contribution**. An app link can be blocked, and a preview does not start work. | On a configured device, one deliberate click starts the selected task. A new user can finish setup and resume it. | [`join-project`](../.swarm/projects/core/tasks/join-project.md) |
| **Live activity**. Direct polling can exhaust a shared anonymous quota. | A throttled visitor sees the last verified update. A fresh shared snapshot restores live status automatically. | [`refresh-board`](../.swarm/projects/core/tasks/refresh-board.md) |
| **Available work**. The audit found two open tasks and only one small task. | The board has a replenishable supply of small, unclaimed tasks across participating projects. | [`refill-queue`](../.swarm/projects/core/tasks/refill-queue.md) |

## Work order

All 20 small tasks can start independently once their definitions reach the default branch and the [sync workflow](../.github/workflows/swarm-sync.yml) creates their issue logs. Each has separate editable files and a protected offline acceptance test. The seven integration tasks connect those changes to the running product.

| Area | Small tasks ready for volunteers | Integration also needs |
| --- | --- | --- |
| Project submission | [`proposal-repo`](../.swarm/projects/core/tasks/proposal-repo.md), [`proposal-eligibility`](../.swarm/projects/core/tasks/proposal-eligibility.md), [`proposal-draft`](../.swarm/projects/core/tasks/proposal-draft.md) | Only the tasks in this row |
| Saved proposals | [`proposal-record`](../.swarm/projects/core/tasks/proposal-record.md), [`proposal-history`](../.swarm/projects/core/tasks/proposal-history.md), [`proposal-feed`](../.swarm/projects/core/tasks/proposal-feed.md) | [`submit-project`](../.swarm/projects/core/tasks/submit-project.md) |
| Approved listings | [`catalog-entries`](../.swarm/projects/core/tasks/catalog-entries.md), [`catalog-snapshot`](../.swarm/projects/core/tasks/catalog-snapshot.md), [`catalog-tasks`](../.swarm/projects/core/tasks/catalog-tasks.md) | Only the tasks in this row |
| External repositories | [`target-links`](../.swarm/projects/core/tasks/target-links.md), [`target-command`](../.swarm/projects/core/tasks/target-command.md), [`target-activity`](../.swarm/projects/core/tasks/target-activity.md) | [`publish-catalog`](../.swarm/projects/core/tasks/publish-catalog.md) |
| One-click contribution | [`join-launch`](../.swarm/projects/core/tasks/join-launch.md), [`join-confirm`](../.swarm/projects/core/tasks/join-confirm.md), [`join-resume`](../.swarm/projects/core/tasks/join-resume.md) | [`route-project`](../.swarm/projects/core/tasks/route-project.md) |
| Live activity | [`activity-budget`](../.swarm/projects/core/tasks/activity-budget.md), [`activity-source`](../.swarm/projects/core/tasks/activity-source.md) | Only the tasks in this row |
| Available work | [`starter-count`](../.swarm/projects/core/tasks/starter-count.md), [`starter-spread`](../.swarm/projects/core/tasks/starter-spread.md), [`starter-replenish`](../.swarm/projects/core/tasks/starter-replenish.md) | Only the tasks in this row |

After the listed prerequisites merge, a maintainer verifies the matching receipts and changes the integration task from `blocked` to `ready` through a reviewed task-file PR. Swarm does not promote dependent tasks automatically. The full milestone counts all 27 tasks, including work still waiting on prerequisites.

For a preview after sync, pick a task from the [board](https://serg1210.github.io/swarm/) or run the following command with an available task reference.

```sh
npx github:serg1210/swarm first --repo serg1210/swarm --task core/proposal-repo
```

## Integration decisions

- GitHub stores public proposals. The visitor confirms publication on GitHub. Keep the issue URL as the receipt. An accepted listing requires owner consent, the [adoption checks](ADOPTING.md#before-a-public-listing) and a reviewed registry change. A closed issue alone has no authority.
- Use the repository and project together for identity. Pay particular attention to two projects named `core`. Keep installation of Swarm separate from choosing the target of a contribution.
- Preserve the design and streaming work in [#142](https://github.com/serg1210/swarm/pull/142). Coordinate empty-queue work with [#143](https://github.com/serg1210/swarm/pull/143). Confirm [#145](https://github.com/serg1210/swarm/pull/145) or equivalent shared publication and review checks are deployed. Maintainers handle changes to protected workflows and any plugin release.
- Keep credentials on the user's device. Require deliberate approval for quota use and public writes. Tests use offline fixtures. The live checks below need consenting participants and an opted-in repository.

## Evidence required before announcing the release

Record links and times against the deployed revision. Leave unchecked items open until observed.

- [ ] Submit a real, approved test proposal. Cancel a second draft. Confirm only one saved issue exists across two clean browsers. Verify rejection, retry and approval paths.
- [ ] Merge an approved external registry entry and confirm both the CLI and a fresh Pages session list it. Remove the entry in a test checkout and confirm stale links cannot start work.
- [ ] Complete one real external fork contribution, including a signed claim, progress, passing checks, independent review, merge and a single credited receipt on the correct project. Exercise Claude Code and Codex, a blocked app link, repeated clicks and returning after setup.
- [ ] Simulate 403 and 429 responses in two clients. Verify last update times, stopped agents, recovery, and that the ledger still matches the repository.
- [ ] Confirm at least 20 eligible small tasks across multiple opted-in repositories at launch. Count again after the implementation work lands. These new tasks are an initial supply and will be consumed.
- [ ] Run the [five-person pilot](LAUNCH.md) and record all five outcomes, at least four unaided previews and three verified PRs. Keep the pilot evidence separate from automated tests.
