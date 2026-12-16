# Compiler integration gate and matched client replay

Related to #332, #333 and #330. This lab makes no GitHub claim and authorizes no release. The Swarm GitBoard is real. The clients replay fixed files with disposable local identities. They do not represent people or independently reasoning agents. The local integrator cherry-picks fixture submissions after checking the exact head and changed path. No owner, reviewer, signature, production sandbox or merge decision is simulated.

## Question and decision rule

Can a later change pass its own check yet regress earlier compiler behavior? Require one nonempty versioned inventory, one passing result per criterion on the same commit, tree, runtime and test digest, zero duplicate IDs and a nonempty log digest. Missing, mixed, stale and changed evidence must fail. Compare one and two local clients under identical caps and collect timings only for the fixed-work experiment. Do not promote if either condition loses behavior. A pass is an internal test result, never permission to merge.

## Method

Use Node 22, Git, Bash, curl and tar in a credential-free disposable environment. Run from this checkout.

```sh
bash experiments/332/run.sh
node experiments/332/summary.mjs experiments/332/results.jsonl
```

The shell wrapper downloads two Swarm commits. The raw trials used files retrieved through GitHub, with blob hashes verified for all six compiler files, the board, project, verification and utility modules. The wrapper itself was syntax checked. Local network restrictions prevented testing archive downloads.

* GitBoard and waitsOn come from #335 at 32ed2dbe0e3cf0a612b824e69f5ba6013f277b43. The fixed compiler and tests come from #347 at a4eb1f6bf48b89e1f050351cbb60db0cf832037e. Both use the Swarm repository license. No runtime package is added.
* Both conditions start with the same committed inventory. The immutable test sources stay in the evaluator. Each submission may add exactly one specified file. The lexer and parser use the same starting revision. The driver waits for both. Each condition runs three claims and three submissions, with one attempt each and identical checks. The two-client arm overlaps asynchronous board calls. Synchronous fixture writes, checks and integration still serialize.
* Ten pairs alternate which condition runs first. Timing includes worker checkout through final verification, excluding bare repository setup, negative controls and post-run diagnostics. Each condition must finish under 60 seconds to count. Per-scenario test timeout is five seconds. Log digests vary with temporary paths and timings. Claims use current time. Fixed Git commit dates make source revisions reproducible.
* The evaluator extracts the exact committed modules into a fresh directory, runs the retained suites after each integration and repeats the full checks before reporting. Output records criteria and SHA-256 digests for audit. This assumes a trusted evaluator and fixture, with no protection against a malicious process or forged results.
* Pair zero includes a separate mutation after measurement. The lexer always returns the token 5. A new narrow check of 5 passes. The earlier lexer and integrated arithmetic tests fail while parser-only checks still pass. The previous successful evidence also fails on the new commit.

## Scope

This measures repeated local orchestration on one fixed problem. It cannot estimate model efficiency, reviewer burden, live throughput, comparative milestone lift or cost. A client is not a model. Test timings are correlated and vary with machine load. The evaluator is opt-in and only covers this fixture. Automatic certification on protected GitHub revisions requires independent authorization and an authenticated evidence path. Keep the gate experimental. Rollback removes this directory and test/integrated-evidence.test.mjs. No production workflow is changed.

## Observations on macOS with Node 22.14.0 and Git 2.50.1

All 20 runs reached the same integrated tree 8cd8f0a7b55a8384363216e4af534bc70ed1ccac, with three distinct submissions per run. Both mutation controls blocked. One client took 3.666 seconds median versus 3.409 seconds for two. The paired difference (two minus one) had median −285 ms and range −503 to +72 ms. Two clients were faster in 9/10 pairs. No additional successful builds were delivered. There were zero credited outcomes. Repeat with actual budget-matched model runs and independent reviewers before using these data to change scheduling.
