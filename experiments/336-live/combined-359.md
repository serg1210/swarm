# From an empty queue to signed work on #359

The candidate planner on #358 ranked #359 first with no ready core task. An agent generated the proposal. A connector relay transported GitHub snapshots, claim, progress, commits and PRs. This was a supervised pilot. The planner and publication safeguards remain off main.

| GitHub events | Seconds |
| --- | ---: |
| Issue #359 opened to task proposal #360 | 189 |
| Proposal to owner-approved contract merge | 15917 |
| Contract merge to published task #370 | 12 |
| Published task to signed claim | 19 |
| Claim to signed solution #373 | 181 |
| Solution to final progress update | 8 |

The proposal-to-merge interval includes waiting between sessions and approval. It does not measure model compute. No token or price inference from empty usage.

Run `node experiments/336-live/verify-359.mjs` on this branch. The offline check validates the recorded signed handoff, file scope, ancestry fields, measurements, tamper rejection and time order. It does not prove independent approval or release. The review and acceptance records on GitHub remain authoritative.

- [Before signing](https://github.com/serg1210/swarm/actions/runs/49742681053) the pinned suite moved from two failures out of three locally to all passing in the disposable VM. The work tree and diff digest matched. [Protected PR verification](https://github.com/serg1210/swarm/actions/runs/49743035821) passed.
- [Combined run](https://github.com/serg1210/swarm/actions/runs/49743077955) assembled #373, #372 (including #369, #358, #348, #342), #367 and #363 on a disposable runner. The combined tree matched b5cd447cc0020dbc6135d99250724bfdf1608a5e. No production branch was merged by the experiment. Run the commands from combined-359.yml in an isolated full clone with the named commits fetched. The YAML copies are inert outside .github/workflows.
- First suite 823 pass, 0 fail, 3 skipped for Codex availability, macOS and nested isolation. Delivered suite 269 pass, 0 fail, with the existing docs-adopting and docs-connector drift exceptions. These suites overlap. Exact log extracts are in combined-359.log.
- Four files merged with changes on both sides. Both planning and the overlap branch populate sourceIssue at different positions in src/project.mjs. The repeated assignment is identical and should be collapsed on integration. No merged credit for an experimental tree.
- #371 exposed dry runs and proposals counted as submitted in the session summary. #372 separates accounting while retaining budget slots. Independent review exercised 512 outcome sequences. The release decision still lacks matched live milestone trials.
