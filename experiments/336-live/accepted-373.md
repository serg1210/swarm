# From ordinary issue #359 to accepted contribution #373

The hypothesis was that an ordinary issue found with an empty queue could become a reviewed task, pass the existing signed submission checks and receive exactly one credit on main. This supervised GitHub run met those criteria. It required an operator to relay stages and the owner to authorize both the contract and solution.

## Observed sequence (UTC, 16 December 2026)

| Event | Time | Seconds from previous |
| --- | --- | ---: |
| #359 opened | 02:49:45 | — |
| Draft contract #360 opened | 02:52:54 | 189 |
| #360 merged | 07:18:11 | 15,917 |
| #370 published | 07:18:23 | 12 |
| [Signed claim](https://github.com/serg1210/swarm/issues/370#issuecomment-7762566429) | 07:18:42 | 19 |
| #373 opened | 07:21:43 | 181 |
| #373 merged | 07:34:06 | 743 |
| #359 closed completed | 07:34:07 | 1 |
| #370 closed completed | 07:34:24 | 17 |

The candidate in #358 ranked #359 first. A separate planner drafted the contract. Publication took 16,118 seconds from issue creation, including the interval between sessions. Acceptance took 17,061 seconds overall and 943 seconds from publication. These are elapsed times, not agent runtime.

Two of three contract checks failed before the fix. The only source change was five added lines in src/receipt.mjs. Missing or null usage becomes an empty object. Arrays and primitive values are rejected. Measured zeros remain intact. The signed receipt is the only other file. See [pre-sign verification](https://github.com/serg1210/swarm/actions/runs/49742681053), [independent review](https://github.com/serg1210/swarm/pull/373#issuecomment-7762640461), [agent decision](https://github.com/serg1210/swarm/pull/373#issuecomment-7762887093) and [owner decision](https://github.com/serg1210/swarm/pull/373#issuecomment-7762885347). Eight distinct check names succeeded. The JSON retains repeated check runs.

## Reproduce acceptance

In a disposable full clone of serg1210/swarm with Node and Git, fetch main and this evidence branch. Run `git show origin/experiment/336-live-intake:experiments/336-live/accepted-373.sh | sh`. The script checks both parents, identical submission and merge trees, the submission using the base verifier, the exact signed work, one valid task receipt, its credit delta and the three contract checks. The before row excludes that receipt from the merged ledger. The log contains selected [replay output](https://github.com/serg1210/swarm/actions/runs/49745040771/job/153242524970). See also [main verification](https://github.com/serg1210/swarm/actions/runs/49744929056), [task sync](https://github.com/serg1210/swarm/actions/runs/49744928950) and [Pages](https://github.com/serg1210/swarm/actions/runs/49744929215).

The public dashboard moved from 72 to 73 of 74 done, with 62 merged and 11 maintainer completions. The handle gained one task and five lines. The activity feed displayed $0.00 for unknown usage (#374). Cost and token counts are unavailable.

One supervised acceptance, zero matched live comparisons. No estimate of comparative lift, cost efficiency or unattended reliability is possible. This does not satisfy the promotion threshold. Local compiler comparisons are separate from live delivery.

[Post-merge sandbox checks](https://github.com/serg1210/swarm/actions/runs/49744928931) recorded macos success and linux success.
