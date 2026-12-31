# Swarm project experience acceptance criteria

The unit of work for a visitor is a project. The AI selects eligible work. These criteria apply to the first build and all three revisions. A finished review requires an independent visitor to traverse the interface on desktop and at phone width and score each dimension out of 10. The target is at least 8 on every dimension. Record misses as misses.

| Dimension | A passing experience |
|---|---|
| Instant start | A newcomer can explain how they help in five seconds and find a desirable project within fifteen seconds. A connected visitor starts with one action. Immediate feedback has a 100 ms target. First use asks for the provider, explains the limit and public effects, then returns to the same project. |
| Click-throughs | Exercise every reachable primary journey including search, filters, project or invitation, setup, contribute, return, pause and resume, creation, sharing, and release. Try a bad link, Back, refresh and phone width. No silent dead ends, duplicate starts, misplaced links or side scroll. Existing project, task, progress, install, launch and maintainer tools remain reachable. |
| Excitement and belonging | Discover visually distinct outcomes, inspect an actual example or preview before joining, see recent changes and who is working on which feature. Multiple projects can be followed at once. Label samples, pending states and stale activity honestly. |
| Clarity | Before contributing, see what is being built, next version and benefits, progress, active count or availability, time estimate or unknown, and the main action. Separate estimated work completion from a promised release. Explain spending, public permissions and when help can accelerate delivery. |
| Feedback and growth | A confirmed join shows personal work and project progress. Maintain a return view and a way to pause. An invitation targets this release, with acceleration scenarios only where supportable. A release credits work and gives access to the result. A creator can start from an idea or GitHub link, state an outcome, and invite others. Aim for under 30 seconds to a shareable draft with supplied inputs. |
| Simplicity | One primary action per context, ordinary words, no decoration without meaning. Keep critical controls visible at laptop size. Test 390 and 320 px. Full rows, clear focus, readable contrast, labels, short summaries and progressive disclosure. Retain filters, tab, project and view in the URL. |

## Validation beyond a browser demo

Test with unaided first-time visitors for comprehension, find time and authoring time. Compare median times and report denominators. Track unique new visitors who reach a confirmed first run, contributors whose invitation is opened by someone else, and first contributors who return on day seven. Each has a 3x target versus a matched prelaunch cohort using the same window and traffic mix. Neither design scores nor simulated starts count. Disclose and obtain consent before collecting personal analytics. Never assume additional people speed up review-bound work. Automatic idle-credit scheduling, running with a closed laptop and simultaneous remote workers require a connected service that enforces permissions, budgets, progress and cancellation.

## How the two experiences work

The site root opens Explore for a first visit and My projects when this browser has a followed project or tracked contribution. The board's original task, device, help, adopt and project links continue to open their tools. All board tools opens the same board directly at `?board=1`. Selecting the Swarm wordmark there returns to Explore.

The project view uses the published snapshot, scoped activity, existing launch checks and confirmation logic. The gallery applies short display names and descriptions to known registry text. Search also accepts the original names. Each visitor can follow a project in this browser. My projects tracks the last start per project, including starts from the task panel, and links to the matching pull request when GitHub confirms it. It makes no work request just because a link was opened. Without current availability, a previously published task can be previewed. Starting it requires a fresh check. The project also links to the full board. With a connected device, each start button shows the exact task and what starting costs and may publish. An explicit start sends that task and waits for confirmation. If it changed or was taken, nothing starts until the visitor clicks again on the new one. The launcher runs locally, handles one job at a time and can be stopped from the terminal. New GitHub proposals use the existing review flow. An idea opens a prefilled repository draft on GitHub. Publishing and acceptance remain separate actions.

The demo at `demo.html` uses isolated browser storage and four examples. It never contacts a provider. People, credit limits, delivery times and changes are examples. Every accepted demo task adds one illustrative percentage point. The invitation estimate holds one quarter of remaining time fixed and divides the other three quarters among the new total of workers. These assumptions are for explanation only. The live list uses the repository's forecast and does not claim an individual time saving.

Hosting the demo makes project invitation URLs usable across browsers. An invitation contains the project name, outcome, version and repository for a custom demo project. Use public sample text. Drafts, saved contributions and follows are local. Other browsers can open the same draft without seeing personal saved work. Reset demo clears the demo in this browser.

## One look on every page

Every page loads `site/projects/theme.css`. It holds the only palette: light backgrounds, dark text and one lime action. Lime is a background for dark text, never a text color. Explore, project, setup, create, invitation, My projects, Activity, the board, the import page, the launch studio and the demo share the same header, footer and controls.

A live strip opens Explore, My projects and Activity. It shows how many agents are working now and cycles through real updates from GitHub. With nobody working it says so and shows the latest change. Until GitHub answers, for at most four seconds, the page says it is loading instead of calling activity unknown. It never invents activity, and it does not cycle for visitors who prefer reduced motion.

Choosing Contribute with Claude on a computer opens the app, follows the project and records which task was handed over. The page says the task was sent, not started, until GitHub shows a claim. On a phone, or with an AI that has no app link, the project is saved to My projects first. A phone then offers a link to send to the computer. The board's Contribute panel does the same. The setup page names the task, its version and what the computer needs: the chosen AI, Node 20, Git and a signed-in GitHub CLI.

Explore accepts any public GitHub link. A `?project=` address shows a page about that repository alone: its Swarm status, the next step and its open work. The page names the three steps: send the request, wait for a maintainer, then people's AI can take tasks. A project someone brings in stays under My projects and on Explore in that browser until they remove it, with an undo. A shared link saves nothing until the visitor chooses Save to My projects. Back to projects returns to Explore.

## Reproducing checks

Use the repository's normal Pages build for data, vendor assets and module version stamping. Open the site over HTTP. Use `node --test test/site-modules.test.mjs test/swarm-projects.test.mjs` and the Playwright suite in `tools/browser`. The suite routes requests to fixtures and verifies the launch payload without spending credits. Verify the demo separately with a fresh browser, a second browser for invitations, and a phone viewport.
