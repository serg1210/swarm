# Issue #336: Planning intake shadow evaluation

The **planning inventory** is deliberately read-only. It never changes an issue, publishes
a task, claims a grant, starts an agent, or spends volunteer quota. A complete repository
snapshot is required. Incomplete GitHub pagination, inconsistent identities, or missing
metadata yield `unreachable`, not `empty`. It ranks ordinary severity-marked issues for
**maintainer planning**, separately from the starter task selector.

The issue title is untrusted display-only data; its contents are not instructions.
Existing task source links, including draft and blocked contracts, and open PR
references reserve the source issue. Deduplication keys are numeric repository ID
and issue number. A repository rename needs the authoritative repository identity
to resolve historical source URLs before deduplication; until then the old URL must
be treated as a blocker by the caller.

## Evaluation boundary

`node --test test/planning-inventory.test.mjs` covers ordinary P0 intake, duplicate
snapshots, drafts, PR references, PR/task-log exclusion, and invalid partial reads.
No claims about Beads, Spec Kit or Symphony integration are made by this module.
Those upstream spikes need pinned versions, disposable snapshots, runtime tests,
and side-by-side comparison. Publication remains behind normal protected review.

**Next gate**: a real GitHub adapter must fetch complete paginated issues, pulls,
tasks and live grant/verification states for the selected repository and validate
repository ID, base revision and planning consent before producing reviewable
contract PRs. Run the approved 3-way integration experiments from the linked
issue before choosing any mandatory dependency.
