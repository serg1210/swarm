# GitHub submission authority experiment (#334)

**Inactive.** No workflow, project or plugin opts in. A signed issue comment is a progress signal. Even a structurally valid fork PR is not proof of a current grant. This experiment does not close #334 or authorize a production pilot.

## Trust boundary and API

Use one preprovisioned branch per stable numeric repository ID and task, named `swarm-authority-v1/PROJECT/TASK`. Pin its initial SHA as genesis. Before use restrict that namespace to one maintainer-controlled writer, prohibit force pushes, deletion and merges, and require a verifier from trusted base code on the target. Never grant volunteers a writer token. Every change adds one commit with the prior tree and exactly one parent. Its canonical JSON message is the state. GitHub's fast-forward check rejects a sibling even after competing reads. This depends on enforcement of the single-writer policy.

Instantiate `githubAuthority({api: board.api.bind(board), repoId, task, genesis})` in a trusted process. Use a read-only client for gate calls. The API uses numeric GitHub repository paths to avoid reusing an old name after transfer.

1. A maintainer resolves project, reviewed contract digest, base, authenticated worker public key and lease expiry in milliseconds. Verify policy, worker consent, prerequisites and review before calling claim. Pass the observed free SHA as expected. The returned commit SHA is the attempt ID. Different grants have unique nonces even for the same worker. A lost claim response requires inspecting the current state and confirming who made the request. Never assign a live grant to an uncertain caller.
2. Supply `authority: {repoId, contract, epoch: grant.record.epoch, attempt: grant.sha}` to buildReceipt. Send progress normally. Sign the exact PR number, head SHA and receipt using publication(grant.sha, receipt, pr, head, identity) after opening the PR. PR creation is provisional. Revoke by exact grant SHA only, including for expired grants. A replacement increments the epoch. There is no automatic renewal.
3. Resolve the PR, protected base and signed receipt independently on trusted infrastructure. Run checkSubmission, existing protected checks and policy checks on the exact checkout first. Only the maintainer may call publish({receipt, envelope, pr, head}). Archive the signed envelope outside the worker branch. Published state is terminal for this key and pins the envelope digest. Repeating the identical request after a lost response returns that decision. A conflicting update requires reconciliation. No credit is awarded by this adapter.
4. Require gate({cwd,base,head,projects,contract,pr,envelope}) for every protected task submission, including direct and fork PRs, regardless of title. Bind event coordinates, policy, contract and projects from the trusted base. The gate rechecks the two Git commits and signed receipt. Missing evidence fails closed. Separately require owner decision, independent review, CI and exact-head integration. Count credit only after confirmed integration.

## Validation and remaining limits

Run `node --test test/github-authority.test.mjs`. The tests use real Git commits and Ed25519 signatures with a simulated Git Data transport. They cover two competing identical claims, same-worker regrant, revocation during publication, expiry, missing evidence, altered coordinates, restart and a lost reply. The local GitBoard fix in #335 uses atomic push and cannot itself secure a GitHub comment transport.

A separate [disposable GitHub branch](https://github.com/serg1210/swarm/tree/experiment/334-cas-7757152747) exercised only the ref primitive. Two sibling commits with parent 609e8d3c2b3d0b118b05835772b081be91ac5cec and tree 5a555f1aeec20dc20db12fac787920533b4e552f were sent in parallel via the GitHub connector with force false. Raw result:

```json
{"winner":"aae16a96a545334d34098826e282b5f336e04af8","success":true,"rejected":"74993a9b3203f8699368e24263fc4ea953a0c89e","status":422,"message":"Update is not a fast forward","readback":"aae16a96a545334d34098826e282b5f336e04af8"}
```

This single race did not exercise live grants, credentials, actions, numeric REST paths or dashboard transitions. The clock is checked immediately before requesting the ref update, not atomically on GitHub's server. Enforce time-based revocation through serialized decisions. A strict server-time deadline needs a transactional authority. Unmerged terminal decisions need a reviewed recovery protocol before deployment. Do not reset refs or reuse task IDs.

Rollout requires a dedicated approved pilot, protected namespace, worker support and a required trusted verification gate. Drain existing claims, pin genesis in trusted config and reject legacy receipts for enabled tasks. For rollback stop dispatch and submissions, drain or revoke grants, preserve the authority history and review unresolved decisions before changing policy. No silent fallback to comments.

The reader validates every single-parent transition and unchanged tree back to the pinned genesis. It refuses more than 32 transitions. This costs one Git Data commit read per prior state plus the tip and genesis. The cap reserves one transition after a new claim. Exhaustion stops new work until a maintainer reviews a checkpoint migration. Ancestry checks cannot distinguish a malicious but structurally valid writer or rollback to an older valid tip, so enforced namespace protection remains mandatory.
