# Automatic selection and signed delivery of #383

## Claim under test

With advance approval for independently reviewed, CI-passing PRs, can a team of agents discover an ordinary issue without a fixed issue number in the selector, release the proposed test, win a signed claim, submit verified work and reconcile exactly one new credit? The acceptance conditions are completed source and task issues, identical merge and signed trees, one valid receipt and preserved existing tests.

## Selection

Main was 50122431b1738222b77cf0831bd5f137b90f7fcd. Candidate #386 used 58279617fbbfce0fa1f9090bf4c52661c5c399d0. The real board had no available core task. The native selector chose #383. The initial handoff failed closed when a parallel final read saw an incomplete file. The host published the refreshed snapshot with an atomic rename and shared the refresh result across concurrent readers. The rerun selected #383 again and produced the same contract as a separately prepared agent draft. The two launch JSON files record the local proposal handoff. Their published field does not describe subsequent GitHub operations. No additional planning model output was needed for retry.

Caveat: examples in the original #386 description unintentionally reserved higher-priority #331 and #366. No live abstention occurred. Selection changed to #331 after removing those examples. The separate #395 repair preserves explicit references and ignores narrative examples. The #385 hold was exercised in controlled restarts only. Do not infer that #383 would have won the corrected ranking.

Run `node replay383.mjs /path/to/candidate /path/to/main` using clean disposable clones at the revisions above with Node 22. The reduced selection fixture retains the exact historical #386 text, the other PR references, issue routing fields and the selected issue. It omits unrelated prose and merged history. It reproduces the two selections only. The observed live reads included three pages of closed PRs.

## GitHub outcome

Times below are UTC on December 16, 2026.

| Event | Time |
| --- | --- |
| Source #383 created | 19:26:57 |
| #388 contract opened | 19:43:14 |
| Contract merged | 19:45:04 |
| #390 published | 19:45:15 |
| [Signed claim](https://github.com/serg1210/swarm/issues/390#issuecomment-7783514278) | 19:45:35 |
| #392 opened | 19:47:49 |
| Solution merged | 19:50:17 |
| #383 closed | 19:50:19 |
| #390 closed | 19:50:33 |

Elapsed 1,400 seconds from issue to acceptance, 302 seconds from publication. The protected check failed only on the obsolete maintainer message. The worker and unfinished-task controls passed. Only the comment in src/board/github.mjs changed. See [pre-sign verification](https://github.com/serg1210/swarm/actions/runs/49888468603/job/153742691088), [independent findings and decisions](https://github.com/serg1210/swarm/pull/392) and the saved receipt. Run `sh /path/to/accepted-392.sh` inside a full disposable clone containing ff7f5f4 to verify the exact submission from the base and replay acceptance.

## What this demonstrates

The agents acted on advance authorization. No new owner interaction during the two deliveries. Mandatory review remained in force at the contract and solution gates. GitHub reads, branch creation, signing handoffs and merge decisions were coordinated through the GitHub connector and local code. The CLI lacked authenticated GitHub access. This is agent-coordinated delivery, with no continuous unattended daemon demonstrated. No distinct GitHub reviewer account was used. The live GitHub adapter still needs serialized grant enforcement. No public multi-worker stress run.

#321 and #383 were selected engineering cases, with no randomization or matched live controls. Work was unmetered. No comparative throughput, idle-time, cost or promotion claim. Local compiler comparisons are separate and produced no verified build lift.

## Integrated replay

[GitHub Actions](https://github.com/serg1210/swarm/actions/runs/49890023855/job/153748205523) confirmed the receipt and three protected assertions on ff7f5f4. The [temporary workflow](https://github.com/serg1210/swarm/blob/9c8d7b02c650f299cca0f27065c30492c9d533f8/.github/workflows/intake-audit.yml) then verified ancestry and ran 104 checks on 5076a08 including #321, #340, #359, #383, the local Git publication gate, compiler evidence and planner. All 104 passed without skips. The earlier three assertions overlap. The worker gained one task and five changed lines with zero invalid receipts. The displayed zero in the aggregate ledger is not a measurement of cost. Workflow removed after the replay. The separate Pages artifact lookup intermittently failed after successful upload (#394).
