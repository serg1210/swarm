# Live Swarm pilot, 15 December 2026 Pacific

**Partial.** The open queue really reached zero. A published task reached a signed pull request. A different ordinary issue reached a contract PR. Neither is counted as an accepted delivery. Audit timestamps in results.json are UTC.

## Reproduce the reads

Use a trusted checkout of the selector revision recorded for each job. Run the commands from the corresponding pinned workflow on an isolated read-only runner. The task files and status are time dependent. The branch-only triggers were removed after capture. No credentials are included.

| Read | Workflow source | Observed |
| --- | --- | --- |
| [Initial](https://github.com/serg1210/swarm/actions/runs/49703269256) | [code](https://github.com/serg1210/swarm/blob/b8e8e94b5d5c3bfb7c3113a53fc36c46384b167a/.github/workflows/intake-audit.yml) | 1 open task #215, #328 already submitted. Found #340 and misclassified #120. |
| [After submission](https://github.com/serg1210/swarm/actions/runs/49704213549) | [code](https://github.com/serg1210/swarm/blob/15189f04fe51ed5633724ae9dd8e5d69c79ace35/.github/workflows/intake-audit.yml) | No open tasks, two submitted. #120 and #340 reserved. #127 incorrectly ranked first. |
| [After routing change](https://github.com/serg1210/swarm/actions/runs/49704692732) | [code](https://github.com/serg1210/swarm/blob/9c1ab404a94c7fa7eb36dbcd852f326567037c6a/.github/workflows/intake-audit.yml) | Both submitted PRs recognized. Only #228 and #321 remained. |

The selector read the live board with the candidate code. Its output is advisory. Counts across captures are not a controlled comparison. #358 also reproduced five misrouted rows on a fixed input before the fix and passed 17 tests afterwards. #228 is a mixed historical report with updates in comments and #321 overlaps existing outbox behavior. Neither is automatically authorized. See #349 and #357.

## Two real paths

1. #340 appeared in live discovery. The maintainer-side pilot selected it while #215 was open. The #345 acceptDraft helper converted an agent-authored bounded spec into #350. Two independent reviews found the scope acceptable. All six protected cases failed with assertions at the baseline. Local Seatbelt denied nested initialization, so that diagnostic ran with sandbox none. This is not an automated empty-queue dispatch. Publication is gated on review and explicit approval.
2. #215 had three prior signed unit-test releases. The worker used GitHubBoard with connector transport because local GitHub DNS was unavailable. It posted a signed claim and confirmed exclusive live ownership before editing, used only the two named paths and ran the pinned check and regression. The initial regression exposed a structuredClone null-prototype mismatch in the test and was corrected. [Cloud VM](https://github.com/serg1210/swarm/actions/runs/49703842194) checked the exact candidate tree, policy, project and task checks with the base verifier. The host built the Ed25519 receipt locally from that evidence and re-read ownership before PR creation. This is not an atomic GitHub fence. The first receipt had null usage, which the schema job rejected (#359). Re-signing with an empty object preserved the work commit. An independent agent verified the two blobs, signature, schema and focused tests. All eight [#356](https://github.com/serg1210/swarm/pull/356) checks passed on the corrected head. The separate owner status remained pending at capture.

Dashboard observation: one signed progress link to #215 at step 3 of 6, then two task PRs (#328 and #356). A restarted connector initially duplicated one progress comment because resumeProgress was missing. The extra marker was retired, and later edits used the original comment. The site was polling and retrying, so no instantaneous latency claim is made. No main branch change, signed acceptance, release or credit is implied.

## Other experiments

#351 reports ten matched pairs of fixed compiler work. Both configurations produced ten builds. This gives zero delivery lift and cannot estimate model productivity. #352 tested one live sibling ref race and a dormant authority adapter. No production authority or protected writer was activated. #354 tested retry parking, explicit intent and bundled dependency handling on a candidate only. The live compiler trial still needs the distinct participants, reviewed manifest and scoped authorization specified in #330.
