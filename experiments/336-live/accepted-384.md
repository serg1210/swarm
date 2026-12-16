# Issue #321 delivery on 16 December 2026

The hypothesis was that the agent team could take an ordinary GitHub issue to one credited merge under a single advance owner instruction, with independent review and protected CI at both gates. The issue had already been open since 14 December. The planning agent explicitly chose #321 after inspecting the broader #228 tracker. No additional owner interaction was needed. The agent coordinator relayed GitHub operations through the connector. The desktop shell had neither working GitHub DNS nor authenticated gh access.

## Reproduce

Use full disposable clones with Git and Node 22. In the evidence directory run `node replay-selection-321.mjs /path/to/planner /path/to/main` with clean trees pinned in selection-321.json. The selection replay includes a simulated temporary hold and a recorded planner response. It makes no GitHub writes. The first choice repeats without the simulated hold.

Run `sh /path/to/accepted-384.sh` from a full clone containing the merge. This checks parent order, merge tree equality, the base verifier and signature, one ledger credit, three lines, empty usage and all three task assertions. The before row excludes the new receipt. See [pre-sign verification](https://github.com/serg1210/swarm/actions/runs/49884687640), [replay and integrated suite](https://github.com/serg1210/swarm/actions/runs/49886023481/job/153734093841) and the temporary [read-only workflow](https://github.com/serg1210/swarm/blob/26284eeaf4521e69a8db2531eb6f5a6e684ca51f/.github/workflows/intake-audit.yml). Workflow removed after execution.

## Outcome

Contract #376 opened at 19:22:31 UTC. Two baseline assertions failed. #379 was published 165 seconds later and [claimed](https://github.com/serg1210/swarm/issues/379#issuecomment-7783002422) after another 92 seconds. The agent verified its signed claim and reran the direct overlap guard before creating a new branch. #384 landed at 19:33:03 UTC, 467 seconds after publication. #321 closed after one second and #379 after 15 seconds. Acceptance replay passed all three tests. The separate integrated run passed 84 of 84 including the earlier #340 and #359 checks on 5012243. Suites overlap. There were zero invalid receipts. The worker gained exactly one task and three lines.

The initial Pages deployment for #384 failed to locate the uploaded artifact. The later build [succeeded](https://github.com/serg1210/swarm/actions/runs/49885939386). The public feed showed the correct unmetered cost after #375. A cached header showed five PRs at 19:34:43 UTC while cleanup continued. GitHub subsequently showed four. Maintainer-only #340 received no donated credit. A misleading sync comment was corrected and tracked as #383.

## Limits

One agent-coordinated delivery under standing approval. One earlier supervised issue #359. No matched live pairs, no proof of unattended CLI operation, no throughput or cost comparison. Native independent identity and production isolation remain separate gates for #331. Avoid inferring atomic GitHub grants from the #367 overlap check or opt-in local adapter #355.
