# Public project discovery

The community directory is separate from the reviewed Swarm registry. A person can explore and contribute to a public project through its existing GitHub issues. Only the project's maintainer can opt into automated tasks. A suggestion creates no claim, run, PR, receipt or credit in either repository.

## Try it

1. Paste [the OpenRA organization](https://github.com/OpenRA) into **Add a project** and select **Check project**. Choose **OpenRA/OpenRA** from the results. A direct repository URL skips the picker.
2. Check the default branch, description, open milestones and project guidance. Open a specific issue. Expand **Prepare a contribution** to review or copy an issue-specific plan for your assistant. This sends nothing. Check for changes in availability and read the discussion before starting. To help without code, reproduce a report and prepare a clear test case.
3. To suggest the repository, add an optional goal, check it again and review the draft. The destination is **serg1210/swarm**. Only GitHub's **Create** saves it. Keep the generated title and identity marker. Return to Swarm to see the issue number. Cancelling the draft publishes nothing.
4. Reopen the site with clean browser storage. The directory links each suggestion to its Swarm issue and a profile bound to the repository ID. Use **Refresh suggestions** to recheck closures. A reviewed registry listing replaces its community entry.
5. Maintainers interested in Swarm automation should follow [Adopting Swarm](ADOPTING.md). A public suggestion is never permission to run code.

## Acceptance checks

Run `node --test test/launch-page.test.mjs test/submit-project.test.mjs test/site-modules.test.mjs` with Node 22, then `node scripts/eval-board.mjs`. These checks use the actual page module with simulated DOM and API responses. The manual checks above still require the deployed page.

| Stage | Pass condition |
| --- | --- |
| Discovery | Offer a choice for an organization. Prefer a matching repository, exclude unrelated, private and archived results and never silently select an owner. |
| Profile | Confirm the slug and immutable ID. Link to the repository, open milestone and contribution guide. Distinguish an outage from no milestones. |
| Work | Exclude PRs, assigned, closed, locked and blocked issues. Screen recent PR titles and bodies for issue references. Show at most three suggestions with an action and a direct upstream link. A copied plan must contain the correct issue URL and exclude free text from GitHub. |
| Proposal | Only a matching open Swarm issue appears in the directory. Cancelling, duplicate clicks, ordinary issues and interrupted reads cannot create a second submission. |
| Handoff | A second browser recovers the same issue. A changed repository ID stops the flow. All project lookups use public reads. No automated task is offered on the strength of a suggestion. |

## OpenRA evaluation

The public repository [OpenRA/OpenRA](https://github.com/OpenRA/OpenRA) has ID 959908. It is a real-time strategy engine. Its default branch is `bleed`. Read [the build instructions](https://github.com/OpenRA/OpenRA/blob/bleed/INSTALL.md) and [the contribution guide](https://github.com/OpenRA/OpenRA/blob/bleed/CONTRIBUTING.md) before proposing a patch.

On December 12, 2026, a read-only check of [Next Release](https://github.com/OpenRA/OpenRA/milestone/36) found three unassigned open reports. [#22651](https://github.com/OpenRA/OpenRA/issues/22651) and [#22631](https://github.com/OpenRA/OpenRA/issues/22631) already had open PRs [#22755](https://github.com/OpenRA/OpenRA/pull/22755) and [#22658](https://github.com/OpenRA/OpenRA/pull/22658). The remaining candidate was [#22689](https://github.com/OpenRA/OpenRA/issues/22689). A useful first step is to reproduce the map editor crash, record the version and map settings, and compare the result on the current default branch. None of these issues is reserved by Swarm.

These are dated observations, not a permanent availability guarantee. The picker samples up to 30 public repositories. Profiles check up to 30 open milestones, one page of recent issues, an additional page for the selected milestone if the first page fills, and up to 100 recently updated open PRs. Older or unreferenced work may be missed. The directory checks up to 300 open Swarm items and identifies partial reads. Opening a specific project separately checks the proposal history across up to 20 pages.
