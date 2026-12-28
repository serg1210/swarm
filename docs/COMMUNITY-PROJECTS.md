# GitHub projects in Swarm

## Who owns what

GitHub is the source of truth. The organization or account on GitHub controls the repository. Its maintainers set contribution rules, manage issues and decide what merges. A person suggesting a repository has no additional rights. A public listing does not imply a partnership.

**Projects** lists the projects that have opted into automation. Public repositories that have not are listed below them, under **Other projects that accept AI-assisted work**. Search covers both lists. A public row opens that repository's issues and pull requests. It has no invented activity, cost, or progress. A reviewed automation project keeps its own tasks, and its page links to **Browse issues and pull requests**. An issue or pull request on GitHub does not automatically become a Swarm worker task.

## How discovery scales

- The versioned [catalog](../site/community-catalog.mjs) holds repository coordinates, name and permanent ID. It loads with the site. An open [project suggestion](../site/proposal-record.mjs) can also create a row without editing the catalog. The page reads one batch of up to 100 open Swarm items. **Show more** reads one more batch. A catalog listing wins over conflicting proposals. Close a suggestion to remove a pending listing. Remove a catalog entry by reviewed change.
- Opening either list makes zero requests to the external repositories. Selecting a row validates the current GitHub slug and numeric ID before reading work. The recommended starting points use a separate sample. Checking a new proposal scans up to 20 pages of Swarm history and suppresses the draft when history is incomplete.
- **All** reads [GitHub issues including pull requests](https://docs.github.com/en/rest/issues/issues#list-repository-issues) with `state=all`. No recommendation filter applies. **Milestones** includes open and closed milestones. **Show issues** filters by milestone number. **Boards** reads [public Projects](https://docs.github.com/en/rest/projects/projects) and [project items](https://docs.github.com/en/rest/projects/items) using the selected repository owner's account type and login. Select a board to see its cards. An owner may have multiple unrelated boards. A card keeps its original repository and item number. Drafts link back to their board.
- Fetch one page of 50 at a time. Follow GitHub's numbered pages or cursor until there are no more public results. Only pagination coordinates are used from GitHub's Link header. The browser keeps up to eight rendered pages per selection for 60 seconds. **Refresh** bypasses that cache. Changing repositories cancels pending reads. No bulk copies, credentials, or background synchronization are required.
- GitHub controls visibility and request limits. The page cannot expose private data or guarantee every item is current between page reads. A failed load provides a retry and a GitHub link. If traffic grows beyond public API capacity, publish a shared, timestamped index of repository identities and proposal states first. Keep live work at the source and measure rate-limit errors before adding any shared work cache.

## Verify a release

1. Open [Swarm](https://serg1210.github.io/swarm/) with clean browser storage. On **Projects**, choose **excalidraw/excalidraw** under **Other projects that accept AI-assisted work**. Compare with [the direct profile](https://serg1210.github.io/swarm/?project=excalidraw%2Fexcalidraw&repositoryId=231283452). Confirm that the heading links to [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) and **More from excalidraw** links to the [owner](https://github.com/excalidraw).
2. Paste [the excalidraw organization](https://github.com/excalidraw) into **Add a project** and select **Check repository**. Choose **excalidraw/excalidraw**. Both routes should reach the same listing with no duplicate proposal. Select **Show milestones and unassigned issues** and compare the description, default branch, milestones and guide with GitHub. Try **All**, **Closed**, **Pull requests**, **Milestones** and **Boards**. A board with no accessible items must not be confused with a failed request.
3. Open an issue. Expand **Prepare a contribution** on an unassigned issue to review the plan. It sends nothing. Recheck availability, related PRs and the project's AI policy before starting. Discuss any work with the upstream maintainers.
4. For a new repository, review the generated proposal. Only **Create** on GitHub publishes an issue in **serg1210/swarm**. For an authorized test, use a consenting test repository, keep the generated title and identity marker, then verify the project appears in a clean second browser. Close the proposal and refresh to verify removal. Cancelling the draft publishes nothing.
5. Maintainers interested in automation can follow [Adopting Swarm](ADOPTING.md).

## Acceptance checks

Run `node --test test/launch-page.test.mjs test/submit-project.test.mjs test/site-modules.test.mjs` with Node 22, then `node scripts/eval-board.mjs`. These checks execute the shipped page module with a simulated DOM and API responses. Live deployment and actual proposal publication are separate checks.

| Stage | Pass condition |
| --- | --- |
| Directory | Render one catalog row with no external fetch. Find a suggestion after 300 other Swarm items. A conflicting ID cannot replace a catalog entry. A registered external project keeps its upstream link. |
| Discovery | Offer a choice for an organization. Prefer an exact match. Exclude unrelated, private and archived results. |
| Profile | Confirm slug and immutable ID. Link owner, repository, milestone and guide. Distinguish an outage from no milestones. |
| Full backlog | Reach item 101 through both sequential paging and **Last**. Preserve closed, assigned, locked and merged work. Filter by a closed milestone. A cached repeat costs zero additional requests. |
| Owner boards | Keep two items numbered 42 in different repositories distinct. Follow a cursor to a draft. Never follow an arbitrary pagination URL or attribute someone else's board to this owner. |
| Starting points | Exclude PRs, assigned, closed, locked, blocked and PR-linked reports from the sample. Offer at most three candidates. Include the issue URL and fixed instructions in a brief. |
| Proposal | Verify a matching open proposal in a second browser. Closing it removes the pending row. Cancelling, duplicate clicks and interrupted reads cannot create a second submission. |
| Failures | A changed repository ID stops the flow. A failed read displays an error. A late response cannot overwrite another selection. All external requests use public GET with credentials omitted. |

## Choosing listed projects

List a repository only when its published rules allow AI-assisted contributions. Read its `AGENTS.md`, `CLAUDE.md` and contribution guide first. [Excalidraw](https://github.com/excalidraw/excalidraw) (ID 231283452) publishes agent guidelines, a [UX Priorities](https://github.com/excalidraw/excalidraw/milestone/4) milestone and labelled good first issues.

OpenRA was the first evaluation project and is no longer listed: its [AGENTS.md](https://github.com/OpenRA/OpenRA/blob/bleed/AGENTS.md) does not permit automated agents to contribute. The evaluation below is kept as a record.

## OpenRA evaluation (December 12, 2026)

The public repository [OpenRA/OpenRA](https://github.com/OpenRA/OpenRA) has ID 959908. It is a real-time strategy engine. Its default branch is `bleed`. Read [the build instructions](https://github.com/OpenRA/OpenRA/blob/bleed/INSTALL.md) and [the contribution guide](https://github.com/OpenRA/OpenRA/blob/bleed/CONTRIBUTING.md) before proposing a patch.

On December 12, 2026, a read-only check of [Next Release](https://github.com/OpenRA/OpenRA/milestone/36) found three unassigned open reports. [#22651](https://github.com/OpenRA/OpenRA/issues/22651) and [#22631](https://github.com/OpenRA/OpenRA/issues/22631) already had open PRs [#22755](https://github.com/OpenRA/OpenRA/pull/22755) and [#22658](https://github.com/OpenRA/OpenRA/pull/22658). The remaining candidate was [#22689](https://github.com/OpenRA/OpenRA/issues/22689). A useful first step is to reproduce the map editor crash, record the version and map settings, and compare the result on the current default branch. None of these issues is reserved by Swarm.

The page replay used a read-only sample of 100 issues and 100 open pull requests. It checked all 100 issue links over two pages. Filtering by milestone 36 retained all three reports even though only one appeared in the recommended set. This replay used captured records and simulated pagination. It did not publish an issue or exercise live board pagination.

The picker samples up to 30 public repositories. A specific repository URL skips the picker. Recommendations inspect up to 30 open milestones, one page of recent issues, an additional issue page for the focus milestone if the first page fills, and up to 100 recently updated open PRs. Older or unreferenced work may be missed. None of those sample limits applies to the full backlog.
