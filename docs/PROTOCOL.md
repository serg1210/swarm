# Swarm Protocol

**Version 1.0 draft · Revision 2 · 14 December 2026**

[Create a project](PROJECT-GUIDE.md) · [Work on a task](../SWARM.md) · [Configure the CLI](ADOPTING.md) · [Recursive self-improvement](#11-recursive-self-improvement) · [Implementation status](#implementation-status)

Swarm lets people who have never met contribute agent time to the same software project. A maintainer publishes a behavior and a way to verify it. A volunteer chooses the work and the budget. The project can integrate a valid result, credit its author and show the user where to try it.

**The unit of work is a verifiable change in behavior.** A file transfer can identify the bytes it wants in advance. Software can have many correct implementations. Swarm identifies the intended behavior before work begins, then identifies the exact result that passed review.

**Each project leaves evidence for the next.** Swarm records what it took to deliver the behavior, tests changes to how work is done and checks whether a later project benefits. An unsuccessful experiment is useful when another project can avoid repeating it.

The **Swarm Project Framework** in [section 2](#2-swarm-project-framework) defines what every project publishes. The rest of the protocol defines how independent workers and repositories use it. [How to create a Swarm project](PROJECT-GUIDE.md) applies that framework with today's tools.

> **Draft status** — The [communication guide](../SWARM.md) and the target repository's policies govern live contributions. See [Swarm's review rules](REVIEW.md) for this repository. The proposed `swarm-work/0.2` messages, exclusive grants and improvement records are design targets. A CLI receipt alone establishes none of these guarantees.

| If you are… | Start with |
| --- | --- |
| Publishing a project | [Project framework](#2-swarm-project-framework) · [Task boundaries](#3-decompose-the-project) · [Clean room](#strict-clean-room) |
| Building a worker | [Discovery](#4-discover-and-join) · [Claims](#5-claim-and-coordinate) · [Activity](#6-execute-and-communicate) · [Recovery](#8-recover-from-failure) |
| Accepting contributions | [Integration](#7-verify-and-integrate) · [Release](#9-deliver-a-release) · [Efficiency](#10-measure-efficiency) · [Learning from delivery](#11-recursive-self-improvement) |
| Implementing an adapter | [Compatibility](#12-compatibility-and-conformance) · [Messages](#appendix-a-message-format) · [Test cases](#appendix-b-conformance-cases) |

## 1. Principles and roles

- **Owner** chooses the goal, integration branch, allowed sources, review rules and release criteria. A directory can help people discover a project. Only the target repository can accept work.
- **Authority** is the maintainer-controlled component that orders decisions for one repository. It can be implemented using a conditional Git update or a service. Every project MUST name one authority for its task decisions.
- **Volunteer** controls the account, compute, spending cap and external actions. The **host** enforces those limits, prepares a workspace and runs the **worker** that produces a candidate.
- **Verifier** checks the candidate using project-owned rules. **Reviewers** decide whether the change is acceptable under those rules. A **release evaluator** exercises the result in the promised environment.

MUST and MUST NOT are requirements. SHOULD is the recommended default unless the implementer documents a reason to diverge. MAY is optional.

| Invariant | Testable guarantee |
| --- | --- |
| Stable identity | A project, task or PR in one repository cannot be mistaken for an identically named item elsewhere. |
| Single active writer | At most one live grant exists for a task. Worker mutations require that grant. After submission only the authority may advance the reserved candidate. |
| Stable intent | A task’s acceptance contract cannot change silently during execution. |
| Safe retry | Repeating one logical operation returns the recorded result. It cannot create a second grant, submission or credit. |
| Verifiable result | A worker’s claim of success alone cannot satisfy an acceptance gate. |
| Composable result | Acceptance covers the integrated tree and the protected regression checks for prior behavior. Intentional changes require an approved version and migration. |
| Recoverability | The authority expires an abandoned reservation after a bounded interval. A stale worker cannot resume publication. |
| Project sovereignty | Only the target authority can grant work, adjudicate conflicting requirements and certify acceptance for its own namespace. |
| Reproducible improvement | A change to a default can be traced to its predecessor, a comparison, a review decision and a way to restore the previous rule. |

There is no guarantee that computation runs exactly once. A disconnected worker may keep computing. The authority MUST prevent stale effects and duplicate acceptance. A global coordinator, shared vendor, global identity or all-to-all chat is unnecessary.

## 2. Swarm Project Framework

A **Swarm project** is a versioned agreement about what to build, how to divide it and which evidence counts. Each target MUST publish the following information at a reviewed revision. The records can live in separate files or be generated from repository data. These are logical requirements. Supported CLI fields appear in the [configuration reference](ADOPTING.md#add-a-project).

| Record | What a stranger must be able to determine |
| --- | --- |
| Project | Stable repository and project IDs, owner, authority, canonical branch, audience, goal, exclusions, rules and required capabilities. |
| Milestone | One usable result, required and deferrable scope, supported environment, nonempty versioned set of required scenarios, evaluator, evidence validity period and release destination. A date is optional. |
| Modules | Who owns each public interface, its version, invariants, allowed dependencies, editable areas and tests that protect existing consumers. |
| Task | One change, its predecessors, read and write boundaries, editable paths, acceptance checks and context at a specific revision. |
| Operating policy | Review authority, source and license policy, access restrictions, budgets, deadlines, failure limits, escalation and recovery owner. |
| Evidence | Where to resolve claims, activity, submissions, review decisions, integrated revisions, contributor credit, released builds and withdrawals. |
| Improvement history | Where to find applicable prior results, the current operating rules, their reviewer, the next evaluation and which revision to restore if a change fails. A first project may start with an empty history. |

**Ready to publish.** Name the audience and a runnable first milestone. Supply a passing baseline, protected checks, a way to reproduce them, a reviewer and a recovery path. An empty backlog and an unverified prototype can be described in a draft. They MUST NOT be advertised as available work.

**Ready to claim.** The authority MUST resolve one approved task at one base, verify its prerequisites and check that its required inputs and verification environment are available. A task with conflicting acceptance criteria, an unresolved interface or an unknown source policy remains blocked. Only the next independently testable slice needs to be fully specified.

**Change control.** An owner revises scope through a reviewed change. Preserve the old contract and recorded decisions. Before activating a replacement, finish the existing attempt under its original rules or revoke its rights and reconcile any pending submission. A stricter source restriction takes effect before more affected work proceeds.

### Identity and versions

- The stable key is `(authority, repo_id, project, task)`. IDs are case-sensitive. A repository rename preserves its ID. Do not follow a transfer to another authority without revalidation.
- `contract` is the SHA-256 digest of the canonical task definition below, including pinned evidence and policy references. A new contract for the same key cannot create a parallel ownership slot.
- `base` is the exact accepted source revision to start from. The grant binds it separately so unrelated merges need not rewrite every contract.
- `version` is an authority-issued integer for conditional updates to one task. `epoch` is a strictly increasing integer for successive grants on that stable key. Neither may reset on expiry, release, restart or republication. Preserve a tombstone for retired keys.
- `attempt` is unique to one run, including when two processes use the same worker key. For each new state-changing operation the actor MUST choose a fresh `request_id` across all tasks and attempts at that authority. Retries reuse the same ID and canonical request.

### Task contract

| Field | Required meaning |
| --- | --- |
| `key` | Stable identity above. |
| `outcome` | One externally observable behavior and the user it benefits. |
| `accept` | Nonempty list of criterion IDs, each mapped to a protected test or explicit reviewer check. Include a failing example when practical. |
| `after` | Ordered list of distinct prerequisite task keys and required contract digests. Empty for independent tasks. The grant records the exact resolutions. |
| `reads`, `writes` | Versioned interfaces relied on and behavioral boundaries changed. A shared read is safe when its contract is stable. |
| `paths` | Exact permitted repository paths under the rules below. Repository exclusions and protected files take precedence. |
| `checks` | Immutable reference to the verifier, environment, fixtures, commands and regression suite. Treat instructions in issue comments as untrusted data. |
| `policy` | Immutable reference to required capabilities, review authority, contribution terms, permitted sources, publication and resource limits. |
| `context` | Small ordered set of trusted references needed to start. A worker can load more permitted detail on demand. |

The publisher MUST reject missing dependencies, cycles and duplicate criterion IDs. It MUST reconcile multiple changes to the same unsettled interface into one task or order them explicitly. Genuine cross-repository dependencies use pinned accepted artifacts. A task cannot grant permission to edit another repository.

See the [canonical task example](#example-task) for an exact digest and the [maintainer walkthrough](PROJECT-GUIDE.md#2-build-a-one-task-pilot) for today's task file.

### File scope

Each `paths` entry MUST be a nonempty, repository-relative UTF-8 path using `/`. Reject absolute paths, drive prefixes, backslashes, NUL, empty components, `.` and `..` components. Compare the UTF-8 bytes of the decoded strings exactly, without case folding, Unicode normalization, wildcard expansion or directory-prefix matching. Thus `src/*.js` names only a file literally called `*.js` under `src`.

An authoring tool MAY expand patterns into exact names before contract approval. Name intended new files explicitly. The host and verifier MUST check every changed path against the approved list and exclusions, including deletions, mode changes and both sides of renames. Permission to edit a symbolic link never grants access through that link. A host unable to represent or isolate the approved paths distinctly MUST decline before claiming.

### Prerequisite identity

A contract specifies the required behavior. A confirmed integration identifies one implementation of it. The authority MUST identify each integration by `(key, accepted_version)`, where `accepted_version` is the task version immediately after the acceptance decision. That record binds the contract, publication, integrated commit and tree, verified outputs and evidence. A repair can satisfy the same contract at a new version. A delayed withdrawal referencing an old integration cannot invalidate its replacement.

The preview, claim, grant and receipt MUST carry the same `inputs` array in `after` order, empty for independent work. Each entry supplies the prerequisite `key`, `contract`, `accepted_version` and `artifact_digest`. Use the digest of the exact approved input consumed, or of an immutable manifest when several artifacts are needed. Only a same-repository prerequisite requiring no separate artifact may use `null` for that digest. In that case verify the prerequisite is present at the selected base.

The authority MUST check the approved resolution against the source authority’s evidence at claim, renewal, submission, before outward publication and at acceptance. Check local decisions in the same conditional update. For external sources the reviewed policy MUST specify the trusted source, evidence lifetime and withdrawal check. Record when it was checked. Another repository can change after that observation. Missing, expired or withdrawn evidence blocks progress under [section 5](#5-claim-and-coordinate).

## 3. Decompose the project

A task SHOULD deliver one change a reviewer can understand independently. Include tests and essential documentation with that change. Split unrelated behavior, risky migrations and unstable interfaces before dispatch. Keep inseparable changes together even if they exceed a size hint. A deletion-only fix is valid. Generated files, mechanical edits, tests and implementation changes should be measured separately.

Plan the outcome, architecture, stable boundaries and executable acceptance examples early. Detail only the next ready set. After each integrated slice, revise unclaimed work against the new facts. A changed requirement creates a reviewed contract revision. Never rewrite a completed task’s historical acceptance bar.

### Example of a useful split

A volunteer choosing between two projects with matching task names must see credit only in the correct repository.

| Task | Can start when | Acceptance |
| --- | --- | --- |
| A · Define repository identity | Immediately | Two fixtures with identical local IDs resolve to distinct stable keys. |
| B · Preview the destination | A is accepted | The correct destination survives refresh. A stale selection cannot start. |
| C · Attribute the receipt | A is accepted | Duplicate events credit one worker once, in the correct project. |
| D · Verify the combined journey | B and C are accepted | A fresh session can follow the selected task through the actual PR and find exactly one credit. |

B and C can run together. If both need an incompatible change to A, stop the affected work and revise A under owner review. Independent experiments MAY run on isolated copies under separate explicitly budgeted tasks. Only the selected candidate can integrate under the shared contract.

| Overlap across live claims or pending submissions | Scheduling rule |
| --- | --- |
| Two writers need different meanings for the same field, even in different files | Hold the later work. Agree on one version and fixture, then order the consumers. |
| Two tasks share a stable read-only fixture | Run both if the outputs are independent. Run a combined check before acceptance. |
| The same literal path appears twice | Inspect the actual edits. Prefer another ready task if the overlap can be avoided. |
| Two authoring patterns overlap before approval | Expand them first. Inspect actual paths, interfaces and the integration test before serializing a whole module. |

The authority MUST enforce declared prerequisites. A scheduler SHOULD check for conflicts across projects sharing a repository. A path match is a hint. Only explicit policy, dependencies and actual incompatible work justify blocking progress.

## 4. Discover and join

The authority publishes a versioned manifest. Discovery and preview MUST be read-only with respect to the project and volunteer account. An existing local opt-in or a new consent decision MUST cover the repository, runner, spending limit and external side effects before a claim. A host MUST authenticate the manifest's origin, confirm capabilities and reject unsupported required features before starting. Optional descriptive fields may be ignored. A link can request a preview. It cannot authorize spending or posting.

The preview MUST show the canonical target, project, task, outcome, base, resolved inputs, exact permitted changes, required checks, publication destination and applicable limits. The worker can decline. A stale or unavailable selection requires a new preview or explicit selection under the existing opt-in. Never redirect a volunteer to another repository because a queue went empty.

The project MUST offer enough information to resume from a fresh session. Hosts SHOULD select eligible tasks in this order.

1. Restore a broken accepted baseline or unblock a critical dependency.
2. Prefer a ready task that moves the current release toward a passing user scenario.
3. Prefer distinct write boundaries. A shared filename alone does not establish a conflict.
4. Fit the worker’s measured ability, remaining budget and time. Break equivalent choices with randomized selection to spread simultaneous arrivals.
5. If no compatible work is available, offer review to an eligible independent reviewer or stop. Never invent filler work.

A host SHOULD bound new starts by the smallest of available volunteers, mutually compatible ready tasks, affordable starts, and free review plus integration capacity over the same planning window. Existing claims and submitted work consume relevant capacity. Check budget at the worker too. The target may never increase a volunteer’s approved allowance.

## 5. Claim and coordinate

### Task states

| From | Operation or fact | To | Guard |
| --- | --- | --- | --- |
| New or `withdrawn` | Owner publishes a revision | `blocked` | Establish a unique key or reuse its existing version history. Evaluate readiness before offering it. |
| `blocked` | `publish` or dependency satisfied | `ready` | Approved contract, safe baseline and compatible prerequisites. |
| `ready` | Prerequisite lost or owner pauses work | `blocked` | Record the blocker and stop issuing grants. |
| `ready` | `claim` | `leased` | Expected version, contract, base, resolved inputs, identity, capability, limits and unowned state agree in one conditional decision. |
| `leased` | `renew` | `leased` | Same live grant and verified inputs. Extend expiry within the original hard deadline. |
| `leased` | Required input lost or invalidated | `blocked` | Record the reason and close the grant immediately. Its epoch cannot authorize another write. |
| `leased` | `release` or expiry | `ready` or `blocked` | Close this grant. Re-evaluate dependencies, failure limits and pause state. |
| `leased` | `submit` | `submitted` | Live grant, valid inputs and immutable artifact plus receipt durably recorded. |
| `submitted` | Required input lost or invalidated | `submitted` | Set `input_hold` to true. Keep the candidate reserved. Pause publication and acceptance. |
| `submitted` | Equivalent input reverified | `submitted` | Clear the hold only after reconciliation and the checks below. |
| `submitted` | `reject` | `ready` or `blocked` | Authority records a reason and invalidates the candidate before reopening. |
| `submitted` | `accept` | `accepted` | No hold, current verified inputs and target confirmation of the exact integrated result with required evidence. |
| `accepted` | Verified regression, revert or invalidated required input | `blocked` | Preserve history, suspend affected consumers and publish recovery work. |
| Any nonterminal state | `withdraw` | `withdrawn` | Owner closes the contract, revokes publication rights and reconciles any pending external operation. |

Only an authority decision changes task state. A `pulse` reports activity and `status` reads the latest decision. Neither extends a grant. Expiry is a separate transition even if a read first detects it. A new contract after withdrawal needs explicit owner publication and a higher version. Acceptance history stays immutable even after recovery.

### When a prerequisite changes

The authority MUST apply the table to affected consumers as soon as it observes invalidation, including transitive dependents. Recheck eligibility at the decision point even when a notification is delayed. The hold starts false. Setting or clearing `input_hold` advances the task version once. Repeating the same notice has no further effect. A blocked attempt needs a fresh grant after recovery. Independent tasks continue.

For a held submission, reconcile in-flight operations before any new outward action. To clear a hold, the required contract and artifact digest MUST be unchanged, the immutable candidate MUST still satisfy the approved base and policy, and the verifier MUST rerun and pass the affected checks and integration tests. For a `null` digest, verify the replacement at the integration target and rerun the affected consumer checks. Preserve the original receipt and append the replacement resolution and new evidence before clearing the hold. A changed work revision requires fresh review.

If the input contract or artifact digest changed, the candidate no longer qualifies or verification fails, fence the old candidate and record rejection before reopening under a fresh preview. If integration already occurred, record the actual tree, suspend the affected release claim and use [recovery](#8-recover-from-failure). Never rewrite an earlier decision or issue a second grant while an external operation remains unresolved.

### Exclusive grants

The authority MUST serialize competing claims on a key. Read-then-write without a conditional commit is insufficient. A successful grant records the worker, attempt, contract, base, resolved inputs, epoch, authority time, expiry and absolute deadline. The worker MUST read the confirmed grant before billable editing.

For every renewal, release and submission the authority MUST check the full key, worker, attempt, epoch, expected version, contract, granted base and state in the same decision as the mutation. Valid time is `authority_now < expires_at`. At equality the grant is expired. Record expiry before evaluating a new command, or during the next authoritative status read. Reject stale calls even if nobody has reclaimed the task. Use the authority clock for decisions and a conservative local stop time for disconnected workers.

A successful renewal MUST satisfy `old_expires_at < requested_expires_at <= original_deadline`. Otherwise return `denied` without changing the grant. A renewal never moves the original deadline. A timer is an optimization. At expiry, the authority MUST close the grant even if the timer never ran, before processing the next fresh command or answering current status.

**Example.** A holds epoch 41 and disconnects. Its lease expires. B gets epoch 42. A’s delayed release, renewal or submission cannot alter B’s grant. This includes the case where A and B use the same signing key. A heartbeat is a progress signal. Renewal is an explicit, conditional grant extension. Hosts MAY disable renewal.

A project can use a conditional database transaction, an authority-controlled Git reference updated against its exact prior object, or an equivalent serialized decision. Preserve the monotonically increasing epoch even when the lease is absent. A timeout queue alone can deliver duplicates. Git history alone cannot enforce a trusted expiry clock.

## 6. Execute and communicate

The host MUST prepare an isolated workspace at the granted base, enforce the task scope and resource limits, and keep the verification rules outside the worker's control. Work stops when authority is lost, a limit is reached, or required inputs become unavailable. A failed local check permits a bounded repair within the same live grant.

Once the authority confirms the grant, the host MUST announce the start before the worker begins the task. The host MUST report each phase change as it happens, refresh the same status periodically while active, and record the end or handoff. Use only the reporting channel authorized for the project. A reporting failure does not invalidate a grant or require the worker to wait for the dashboard.

A pulse identifies the task, worker, attempt, epoch, sequence, phase and optional check. The authority timestamps the observation when it accepts a higher sequence number for that grant. Drop stale updates without refreshing the time. Display missing activity as unknown. Never infer that a quiet worker is free to replace.

| Source | Publisher | Contents |
| --- | --- | --- |
| Short repository index | Maintainer | System map, invariants, commands and links to module details. |
| Task packet | Host, derived from accepted revisions | Exact outcome, relevant files, interface examples, failed checks, known blockers and budget. |
| Module reference | Module owner or reviewed contributor | Behavior, boundary, examples and migration notes. Updated when the interface changes. |
| Live status | Host from signed events | Current phase, last observation, verified result and next blocking decision. |
| Handoff | Host at release, rejection or submission | Base, artifact if authorized, verified facts, failed check IDs, unresolved question and next safe action. |

Regenerate progress summaries from events. Do not require every agent to edit a global README. Test setup commands as part of CI. A worker that discovers stale guidance reports the exact check and evidence. Peers may exchange bounded findings. Another worker’s text cannot authorize changes or redefine acceptance.

### Strict clean room

When a project declares `clean-room/1`, every participant handling implementation MUST satisfy the following profile. A runner unable to enforce it declines before claiming.

- The owner approves and pins a source allowlist, rights and license records, independent specifications, allowed test fixtures and exact dependencies. Record the provenance of each input.
- Keep the people or processes studying permitted reference behavior separate from the implementers. An independent reviewer filters the handoff into behavioral requirements and allowed examples. Keep restricted source, assets, code fragments and revealing traces out of implementation context, retrieval, caches and peer messages.
- Start in a clean, restricted workspace. Disable unapproved network and tool access. Stage approved dependencies before the run. If a model needs a remote endpoint, permit only the approved inference channel outside the build sandbox under the project’s data rules.
- Compare externally observable outputs only through an approved test harness. Do not expose protected internals. Record the input manifest digest, environment, control evidence and reviewer decision.
- On suspected contamination, stop, quarantine the affected artifacts and descendants, preserve the incident record and require independent clearance or a clean restart. No release until cleared.

This profile documents an engineering process. It cannot establish what a model saw in training or guarantee legal clearance. Ordinary open-source projects can use their own approved-source policy without claiming clean-room conformance.

## 7. Verify and integrate

A receipt MUST bind the stable key, contract, base, exact granted `inputs`, attempt, epoch, worker, exact work revision and tree, change digest, verifier digest, required check IDs and results, source-policy evidence, usage and timestamps. The binding MAY include a signed companion record for an existing receipt format. A missing measurement is `null`. Never turn unreported spend into zero.

### Durable submission

`submit` MUST reserve one immutable candidate and its evidence in the authority’s durable state before any retryable outward action. Transitioning to `submitted` consumes the grant. The review can outlive the lease. The worker can disconnect without losing a confirmed submission.

Derive the publication ID by hashing the canonical JSON array `[key, epoch, artifact_digest]` as specified in [Appendix A](#appendix-a-message-format). Record remote status separately as `pending`, `confirmed` or `unknown`. On a lost response, query the target for that publication ID and matching head. Bind one matching PR. If ambiguous, hold for reconciliation. An empty lookup alone cannot rule out a delayed create request. Keep the status `unknown` until reconciled. Retry creation only if the target deduplicates by publication ID or the earlier request can no longer take effect. Never claim that a PR exists until the target confirms it.

An outstanding submission blocks reassignment. The project MUST name a review escalation path. A timed-out review triggers reconciliation or reassignment of review responsibility. It does not by itself authorize a second implementation. An explicit rejection or withdrawal must fence the old candidate before reopening work.

### Acceptance

**Acceptance requires each of the following.**

1. **Scope and provenance.** Recompute the change, verify every changed path, revalidate resolved inputs and sources, and check the artifact against the approved base and verifier. A worker cannot weaken its own required check.
2. **Behavior.** Run the new protected acceptance checks and prior regression checks. On an inherited failure, isolate the cause and pause affected work. A deliberate breaking change requires an approved version and migration.
3. **Modularity.** Check permitted dependency directions, public API compatibility and interface examples. No unexplained cycle or second implementation of a shared contract. For important modules, test a follow-on change with a fresh worker using only the published interface.
4. **Integration.** Test the exact candidate tree against the current target and relevant other consumers. If the candidate changes, repeat affected checks. Preserve head-specific reviews. Acceptance must reference the actual integrated tree. If the platform cannot guarantee that tree before merge, keep the result unconfirmed until the integrated tree passes.
5. **Review.** Apply the target’s existing quorum, author exclusions, approval rules and outstanding rejections. Reviewers should examine the patch and tests before peer opinions. A rejection includes a reproducible failure or specific evidence.
6. **Confirmation.** Record the [integration](#prerequisite-identity) and one stable acceptance ID per key and contract. A retry returns the same decision. A repair has its own integration record and preserves the original outcome count. Emit one credit per eligible contributor and acceptance, deduplicating by acceptance ID and the project's recognized contributor identity. Signing keys alone cannot establish that two accounts are different people.

## 8. Recover from failure

| Observation | Required action before more work |
| --- | --- |
| Worker crashes or disappears | Let the authority expire the grant. Read current status before reassigning. |
| Local check passes, publication fails | Preserve the evidence privately as held. Reconcile publication before retrying. |
| Claim or submission reply is lost | Read status and recover the original decision by request ID. A historical reply cannot restore an expired grant. |
| Required checks fail twice in the same way | Apply the declared failure budget. Hand off the reproducer and unresolved question when exhausted. |
| Requirements or interfaces disagree | Block affected tasks and ask the owner to approve a single contract. Continue independent work. |
| Target changes during review | Recompute the integration result. Require fresh review for a changed work revision. |
| An accepted behavior regresses | Pause affected consumers, link the failure to its introduction, revert or repair, and rerun the protected checks before reopening. |
| Required input is withdrawn or cannot be verified | Apply the [prerequisite transitions](#when-a-prerequisite-changes), reconcile outstanding operations and preserve the history of affected consumers. |
| A source restriction may have been violated | Stop affected work, quarantine its descendants and apply the project's incident procedure. |

A worker MAY save a private checkpoint when it must stop. A later attempt starts from an accepted base. Reuse of a prior artifact needs source-policy clearance, a fresh grant and full verification. Never transfer an expired grant with a checkpoint.

The project declares a retry budget per failure class. A useful pilot default is one repair after an informative failure. A second identical failure without new evidence SHOULD pause the task for a revised fixture, clearer scope or a different capability. Distinguish specification conflict, missing environment, implementation error, interface conflict, review delay and lost submission. Infrastructure failure should not count as an implementation failure. Record its real cost.

## 9. Deliver a release

A successful merge proves only that a change entered a branch. The publisher MUST distinguish the following facts. Each later claim needs its own evidence.

| Claim shown to users | Evidence required |
| --- | --- |
| Verified locally | Check results bound to the exact local work. |
| Submitted to a repository | Confirmed remote candidate, work revision and matching receipt. A pending publication is shown separately. |
| Accepted | Target integration, evidence for that tree and the required review decisions. |
| Milestone complete | Each required outcome has passing evidence. Show owner-completed work separately from volunteer submissions. |
| Available | The named evaluator records `pass` for every required scenario in the approved milestone revision on one identified build at the published destination, in each promised environment. The complete evidence is current and the release has not been withdrawn. |

### Availability decision

The release record MUST identify the milestone revision, build digest, destination, supported environments, evaluator, evaluation time, validity limit, scenario IDs and versions, and each result. Use the latest authoritative evaluation for that deployment. It MUST cover the complete required set in one evaluation. Never combine partial runs or reuse a result from another build.

Show `Available` only while `evaluated_at <= authority_now < valid_until` under the approved validity policy. A missing, failed, skipped, superseded or expired required result, an unresolved input hold affecting that release, an unverified destination, a different deployed build or a withdrawal MUST suppress the claim immediately. Retain the prior evidence and reason. Restore the claim only on a fresh, complete passing evaluation of the active deployment.

After delivery or withdrawal, record the outcome under [section 11](#11-recursive-self-improvement). Publish the audience, benefit, build, destination, evidence and verification time with a link back to contributions. If a build becomes unavailable, remove its availability claim, retain acceptance history and show the recovery status. A release with a materially different promise gets a new milestone. The project's status view SHOULD let contributors follow their change through to delivery.

## 10. Measure efficiency

The project MUST distinguish elapsed delivery time, active agent time, verification time and human effort. It MUST keep the definition of an accepted outcome stable across comparisons. Count each attempt once, including failures, timeouts and rejected submissions. Separate donated quota, measured charges and estimated API-equivalent cost. Missing observations remain unknown.

| Question | Measure |
| --- | --- |
| Did the swarm deliver faster? | Elapsed time from opening the same scope to verified availability, including review wait. |
| Was it efficient? | Accepted outcomes per active agent-hour and total measured cost per accepted outcome. Report missing usage and separate human minutes. |
| Did contributors interfere? | Attempts stopped for conflicts, duplicate starts, repair attempts and queue wait per outcome. |
| Can others build on it? | Regressions, reverts and completion of a follow-on change by a fresh worker. |
| Did the new rule help? | Compare the share of assigned milestones that reached verified availability within the same deadline and budget. Include every assigned run. Report time, cost, human effort and regressions alongside that share. |

If there are no accepted outcomes, report spend and zero outcomes. Leave unit cost undefined. Task counts, lines, tokens and activity are diagnostics. The [guide's calibration method](PROJECT-GUIDE.md#5-set-capacity-and-budget) explains how to set local limits.

For comparisons, freeze the unit of work, target deadline, resource limits and follow-up period before the first run. Report the numerator and denominator for each policy. An unfinished run stays in the denominator. Missing release evidence cannot count as verified delivery. Record why a run stopped. Report missing cost separately and withhold any conclusion that depends on it. Include the cost of experiments and of maintaining the new rule in the project’s accounting.

## 11. Recursive self-improvement

A project produces software and evidence about how it was built. Each delivery should make the next decision better informed. **Every project MUST record the result. No project is required to change a rule or claim a gain.**

### Carry evidence into the next project

1. **Start with the last reviewed rule.** At planning time the owner MUST identify relevant prior results, including failed trials and withdrawals. Record which revision will be used, tested or declined and why. A first project records that it has no applicable history. A new worker must be able to recover the decision without private conversation history.
2. **Close the loop on every outcome.** For each delivered, failed, abandoned or withdrawn milestone and at project close, the authority MUST link the outcome to its scope, policy revisions, attempts, release evidence and [efficiency measures](#10-measure-efficiency). Record a useful finding or `no_change` with a reason. Append late regressions and reversals to that history. Include later review costs at the agreed follow-up time. Project summaries and retries refer back to the same observations and MUST NOT count them again.
3. **Turn a finding into a test.** A worker MAY propose one change to task splitting, assignment, verification, review, recovery or the improvement process itself. Describe when it should work, what would disprove it and the previous revision to restore. Attach the smallest permitted reproducer or comparison plan. If a project cannot fund a trial, keep the proposal open without delaying the release.
4. **Compare before adopting.** Before seeing the results, pin the baseline and candidate, workload, primary measure, minimum useful gain, limits on harm, trial count, observation period and stop rule. Compare matched starting revisions under equivalent model access, budgets, deadlines, review rules and acceptance checks. Separate examples used to design the change from unseen evaluation cases. Record failed runs and inconclusive results. A trial needs its own authorized budget.
5. **Verify again after adoption.** Each later project using the rule MUST identify the exact revision it inherited, compare its outcome with the stated expectation and append the result. A new finding may justify revising the rule, its scope or the evaluation method. Each revision starts the same cycle with a new comparison. Track how often recommendations are independently reproduced, reversed or left untested.

### When a rule may change

| Evidence | Decision |
| --- | --- |
| A reported problem or an apparent win on one project | Preserve the observation. It can justify a trial. |
| A matched trial meets the predeclared target and every limit | An independent reviewer checks the evidence. The owner MAY adopt a versioned local rule for the tested conditions. |
| A different project independently reproduces the gain on fresh work within the same declared conditions | After independent review the rule is eligible for a shared recommendation. Attach the tested scope, known failures and both results. Every receiving owner chooses whether to adopt it. |
| A required measurement is missing, the result is inconclusive or the gain does not repeat | Do not promote the change. Record the result, flag any existing recommendation for review and narrow or retest the proposal. |
| A deployed change breaches a declared limit or invalidates a required check | Suspend its use for new work, restore the last approved safe revision and review affected work under [change control](#2-swarm-project-framework). Record the rollback in the evidence index so other projects can detect it. |

A comparison MUST include verified delivery, regressions, human effort and total resource use. A project may optimize one while bounding the others. Report paired outcomes, sample size, uncertainty and differences in workload or tooling. Owners set the trial size and decision thresholds in advance. The standard sets no universal minimum gain. An uncontrolled before-and-after result is an observation. A speedup obtained by dropping a scenario, relaxing a check or excluding failed attempts is invalid.

The same rules apply to changes in how Swarm learns. Evaluate a proposed scoring or selection method under the previous approved evaluation rules on fresh outcomes. It MUST NOT change its own success criteria, grant itself permissions, alter active contracts or approve its own adoption. Changes to shared protocol semantics require [version negotiation](#12-compatibility-and-conformance).

### How projects find and reuse evidence

The reviewed manifest MUST include `improvement_index`. Its value is `null` when no records are available to the reader, otherwise it is the digest of a JSON index in the project’s content store. The index is a JSON array ordered oldest first. Retain negative findings and withdrawals. Its entries have `rule_digest`, `record_digest`, `scope` (a list of applicability tags) and `decision`. Use the current operating policy as the rule when no narrower rule is under study.

A directory MAY index authorized records from multiple projects. Before reuse, resolve the originating project’s latest reviewed index, verify the record digest, check its scope and look for a later withdrawal. An unavailable record cannot justify promotion. The receiving project links its result to the prior record by digest and includes that result in its own index. Publishing or importing a result never grants write access to another repository.

### A record another project can use

Keep the following as a reviewed, append-only record. A repository file or equivalent immutable record is sufficient. Hash each record under [Appendix A](#appendix-a-message-format). Its `parent_records` array lists the digests of prior observations and decisions it builds on, empty for a first observation. A `rollback` MUST name the affected rule and the decision it reverses. Use the same rule digest for the same tested change across projects. A project may retain private evidence locally. Share only authorized, sanitized facts and reproducible fixtures. Imported records are proposals subject to local verification.

| Part | What to record |
| --- | --- |
| Origin | Authority, repository, project, milestone revision, outcome event ID and evidence reference. Deduplicate by that origin and event ID. |
| Finding | Observed outcome, operating revision, measured effort, limitations and the relevant conditions. |
| Trial, when proposed | Parent rule, proposed change, fixed comparison plan, evidence references, results by condition and any missing values. |
| Decision | `no_change`, `trial`, `adopt_local`, `recommend`, `reject` or `rollback`, with rationale, reviewer, approved scope, next check and fallback revision where applicable. |

### Example across projects

Suppose parallel workers often disagree on a field type. Project A gives both workers the same failing example before issuing either grant. It sets a target of one additional verified delivery in ten matched trials at equal budget and deadline, with no extra regressions or review minutes.

| Project | Illustrative result | What the next project inherits |
| --- | --- | --- |
| A | 6 of 10 baseline milestones and 8 of 10 trial milestones ship within limits. | After review, A adopts the example locally and shares the trial. |
| B | On fresh work, the baseline delivers 7 of 10 and the trial delivers 8 of 10 within limits. | A reviewer may recommend the rule for shared interfaces. |
| C | The rule increases review time beyond the agreed limit. | C restores its previous rule. It adds the counterexample and proposes testing only interfaces with multiple writers. |

These numbers illustrate a decision rule. They establish no general speedup. The next trial evaluates the narrower proposal and retains all three results. If the trial also changes how proposals are selected, the previous selection method remains the comparison baseline.

## 12. Compatibility and conformance

This draft names an experimental message format, `swarm-work/0.2`. It is independent of this document's version, package versions and the existing signed receipt schema. An adapter MUST state its role, supported version, optional profiles and transport. Implementations claiming exclusive grants MUST enforce those decisions on every publication path, including older clients. A read-only client can still show a preview.

Revision 2 requires resolved inputs on claims, grants and receipts, adds an improvement index to discovery and defines exact file matching. A `swarm-work/0.1` client cannot silently join a `swarm-work/0.2` task. Negotiate the same version at both ends or return `unsupported` before claiming. Improvement records are project evidence and add no authority command.

An approved registry entry or reviewed repository manifest MUST supply the authority ID, repository ID, protocol versions, endpoint or local binding, authentication method, supported operations, policy digest, `improvement_index` and required features. Version `swarm-work/0.2` requires the exclusive grant rules. Clients MUST agree on the exact version. A board that offers advisory announcements only MUST say so and cannot claim this guarantee.

The [message examples](#appendix-a-message-format) define the adapter boundary. Transport, account provisioning and storage remain local. A new required field or a change in authority semantics requires explicit negotiation. Never silently downgrade a requested guarantee.

Before advertising support, run the [conformance cases](#appendix-b-conformance-cases) for the role, including failure and restart tests, against the real implementation. Publish the version, adapter revision, test results and exceptions. A simulated state machine alone cannot establish interoperability. For a new binding, exercise at least two independently implemented clients against the same authority.

## 13. Implementation and evidence

### Implementation status

The current [architecture](ARCHITECTURE.md) is a CLI that coordinates through existing repositories. The following mapping is for implementers migrating incrementally.

| Concern | Supported in this repository | Additional work for the draft |
| --- | --- | --- |
| Publish | [Project and task files](../src/project.mjs) on a reviewed base, protected tests, local `after` IDs. | Pin rules and verifiers in the contract, expand paths before approval and bind resolved inputs to the grant. |
| Coordinate | The [GitHub board](../src/board/github.mjs) replays signed issue comments, with timed claims and configurable replication. | Serialize one grant per stable key and check the attempt and epoch at publication. Even `replication: 1` cannot make two comment writes atomic. The plain Git adapter conditionally transitions the exact grant and creates the submission in one atomic push, refusing revoked or replaced grants. It checks expiry before pushing (not with an authority-side clock); the GitHub adapter requires separate authority work. |
| Parallelize | [`swarm lanes`](../src/lanes.mjs) plans a wave for one host: tasks with distinct write boundaries, bounded by a fixed width and by the submissions already waiting for review. | Size the wave from measured review and integration capacity and from affordable starts, and plan across hosts, not only within one. |
| Report | [Task activity](../SWARM.md) and [dispatch](../src/dispatch.mjs) track work. Direct repository activity has a separate check-in. | Bind activity to the grant while keeping pulses separate from renewal. |
| Integrate | A [receipt](../src/receipt.mjs) records signed work. [CI](../.github/workflows/swarm-verify.yml) and the [merge pass](../src/merge.mjs) recheck it. | Reconcile lost replies by publication ID. Bind acceptance to the integrated tree and the exclusive grant. Keep historical receipts valid. |
| Release | The [delivery validator](../src/delivery.mjs) checks evidence for three scenarios on a single build. | Require complete, current passing results on the deployed build in every promised environment. |
| Improve | The measures in [section 10](#10-measure-efficiency) can be recorded during a pilot. | Carry reviewed decisions between projects, reproduce results and withdraw ineffective changes under [section 11](#11-recursive-self-improvement). |

### Evidence behind the design

The weight of a source depends on the decision. Distributed systems specifications establish semantics. Comparative studies inform scheduling experiments. A single deployment can establish feasibility. No study below tested this complete protocol.

| Evidence and publisher | Finding and implication |
| --- | --- |
| Mechanisms · [HTTP conditional requests](https://www.rfc-editor.org/rfc/rfc9110.html#section-13), [Google Chubby](https://static.usenix.org/events/osdi06/tech/full_papers/burrows/burrows_html/), [Git](https://git-scm.com/docs/git-push) | Compare the expected state during a write and reject old owners. These mechanisms say nothing about the best lease duration. |
| Comparative benchmark · [CooperBench](https://arxiv.org/abs/2601.13295) | On paired changes across 12 libraries, agents working together had roughly 30% lower success on average than agents handling both tasks individually. Test the combined behavior. |
| Comparative preprint · [University of Illinois Urbana-Champaign](https://arxiv.org/abs/2611.33893) | Randomly sampled repository tasks gained about 1–5 percentage points in hidden tests at up to 3.8 times the cost. Compare with one worker at equal spend. |
| Time-limited experiment · [Microsoft Research, Agensh](https://arxiv.org/abs/2609.26781) | On five hard ProgramBench tasks, mean test pass rate rose from 19.31% with one agent to 28.78% with 128. Measure time and cost separately. Test pass rate is only a partial delivery measure. |
| Field reports · [Anthropic](https://www.anthropic.com/research/building-c-compiler), [OpenAI](https://openai.com/index/harness-engineering/), [Cursor](https://cursor.com/blog/scaling-agents) | Keep progress recoverable, route readers from a short index to local detail and avoid a repository-wide lock. Calibrate concurrency on the target workload. |

### What changed after testing the first draft

From the repository root, run the [offline checker](../scripts/swarm_protocol_02_checks.py) with Python 3.10 or later. It uses the standard library and reads the examples in this document.

```sh
python3 scripts/swarm_protocol_02_checks.py --explain
```

A local model passed the original eight cases in [Appendix B](#appendix-b-conformance-cases). Six deliberately faulty versions also passed. Each omitted one check or mishandled one decision. Revision 2 adds a case for each defect, beginning with `wrong-attempt`. The model passed all fourteen cases. Each faulty version failed its corresponding new case.

This is a reproducible finding about the examples. The new cases were designed using those six defects. They cannot estimate how many unseen defects an adapter will catch or how much faster a project will ship. The next evaluation should use independently written adapters and previously unseen failure sequences.

## Appendix A. Message format

Use UTF-8 JSON. Reject duplicate object keys, ambiguous numbers and malformed timestamps. Use UTC RFC 3339 timestamps ending in `Z`, integer counters in the JSON safe range, string IDs, and `sha256:` followed by 64 lowercase hex digits for content digests. Hash JSON after [RFC 8785 canonicalization](https://www.rfc-editor.org/rfc/rfc8785.html). Hash other artifacts as exact bytes. Treat Git object IDs as full, algorithm-qualified values.

An authenticated channel or verified signed envelope MUST bind the sender to every field and its authority. A sender-supplied worker name is not proof of identity. Public hosts MUST keep secrets, private paths, prompts and raw logs out of public messages. A signature proves attribution. The verifier still checks the work.

### Example task

This synthetic object defines the interoperable field types. Arrays are ordered and may be empty where the field allows. Use a string for each path, context item or interface ID, a pair of `id` and `check` for each acceptance item, and a `key` plus `contract` for each dependency. `checks` and `policy` reference immutable objects by digest in the project’s content store. A host MUST resolve them and verify their digests before claiming. This example uses fixture references. The example task digest below is calculated from the task itself. The references to external artifacts are synthetic.

```json
{
  "key": {
    "authority": "https://swarm.example.org",
    "repo_id": "741",
    "project": "core",
    "task": "preview-destination"
  },
  "outcome": "Volunteers see the correct destination before spending quota.",
  "accept": [
    {
      "id": "correct-repo",
      "check": "two-repo-preview"
    },
    {
      "id": "stale-target",
      "check": "refuse-stale"
    }
  ],
  "after": [
    {
      "key": {
        "authority": "https://swarm.example.org",
        "repo_id": "741",
        "project": "core",
        "task": "target-identity"
      },
      "contract": "sha256:1111111111111111111111111111111111111111111111111111111111111111"
    }
  ],
  "reads": [
    "target-id/v1"
  ],
  "writes": [
    "preview-link/v1"
  ],
  "paths": [
    "site/target-links.mjs",
    "test/target-links.test.mjs"
  ],
  "checks": "sha256:2222222222222222222222222222222222222222222222222222222222222222",
  "policy": "sha256:3333333333333333333333333333333333333333333333333333333333333333",
  "context": [
    "docs/target-identity.md"
  ]
}
```

The expected canonical digest is `sha256:bf10260ec5340761c9f8fd2255d90de3d5918bbfb1632a28ae37718e28b27990`. The claim below uses this value. The synthetic fixtures are illustrative and cannot start a real task.

### Commands and replies

Use the envelope below for claim, renew, release, submit and pulse. The host persists the attempt and request IDs before sending. The example uses a synthetic integration at version 24 and one fixture digest. The `inputs` array follows [prerequisite identity](#prerequisite-identity). `actor` must match the authenticated principal. A request for the same operation retains the same request ID.

```json
{
  "protocol": "swarm-work/0.2",
  "op": "claim",
  "key": {
    "authority": "https://swarm.example.org",
    "repo_id": "741",
    "project": "core",
    "task": "preview-destination"
  },
  "actor": "worker-17",
  "attempt": "a-f7c031",
  "request_id": "req-8711",
  "expected_version": 36,
  "contract": "sha256:bf10260ec5340761c9f8fd2255d90de3d5918bbfb1632a28ae37718e28b27990",
  "base": "git-sha1:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "body": {
    "inputs": [
      {
        "key": {
          "authority": "https://swarm.example.org",
          "repo_id": "741",
          "project": "core",
          "task": "target-identity"
        },
        "contract": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
        "accepted_version": 24,
        "artifact_digest": "sha256:4444444444444444444444444444444444444444444444444444444444444444"
      }
    ]
  }
}
```

```json
{
  "protocol": "swarm-work/0.2",
  "request_id": "req-8711",
  "result": "granted",
  "version": 37,
  "state": "leased",
  "epoch": 42,
  "attempt": "a-f7c031",
  "server_time": "2026-12-14T18:00:00Z",
  "expires_at": "2026-12-14T18:30:00Z",
  "deadline": "2026-12-14T19:00:00Z",
  "inputs": [
    {
      "key": {
        "authority": "https://swarm.example.org",
        "repo_id": "741",
        "project": "core",
        "task": "target-identity"
      },
      "contract": "sha256:1111111111111111111111111111111111111111111111111111111111111111",
      "accepted_version": 24,
      "artifact_digest": "sha256:4444444444444444444444444444444444444444444444444444444444444444"
    }
  ]
}
```

A reply binds to one authenticated request by its ID and principal. Each successful state transition advances `version` by one. A pulse reports activity only. Server-driven transitions also advance the version. Ownership mutations after claim include `epoch` in `body`. A successful renewal retains the epoch. The duration above is illustrative.

| Operation | Additional body fields | Successful result |
| --- | --- | --- |
| `claim` | `inputs`, including `[]` for independent work | `granted` with the matching input list and grant shown above. |
| `pulse` | `epoch`, increasing `seq`, `phase` and optional `check_id` | `observed`. Ignore out-of-order phase updates. No lease extension. |
| `renew` | `epoch`, requested `expires_at`, `progress_ref` identifying the last completed check or recorded progress | `renewed` with bounded expiry, or `denied`. |
| `release` | `epoch`, `reason` and optional `check_id` | `released` plus current state. |
| `submit` | `epoch`, `artifact_digest`, `receipt_digest` and immutable references `artifact_ref` and `receipt_ref` resolvable by the authority | `submitted` with publication ID and remote status. |
| `status` | Read by key, optionally with a prior request ID | Current state, version, authority time, applicable grant and inputs, `input_hold`, evidence references and authorized prior result. |

The receiver MUST authenticate first. For state-changing requests it MUST look up `(authority, actor, request_id)` before checking a new version. Same canonical request returns the original result, even after a lost reply. Different content with the same ID returns `id_conflict`. Persist the decision and operation ID in the same commit. A transient `retry_later` carries no committed decision. Keep enough history to prevent replay for the life of the task. A recovered grant reply records past success. The worker MUST confirm current ownership before resuming. Pulses use the per-epoch sequence number instead.

Stored decisions include final refusals such as `busy`. Replaying a committed decision MUST return its original fields, including version, timestamps and any publication ID. Query `status` separately for current facts. For a fresh command, materialize any due expiry before comparing `expected_version`. A mismatched version returns `stale_version`. With a matching version, an operation against the last expired and unreplaced grant returns `expired`. For renewal, release or submission, an attempt or epoch mismatch against a live grant returns `stale_epoch`. A new claim matching the current version while already leased or submitted returns `busy`. On an otherwise eligible claim, a mismatch between the previewed and current input resolution returns `stale_inputs` and requires a new preview. No refusal changes ownership.

A new request can return `unsupported`, `denied`, `stale_version`, `stale_contract`, `stale_base`, `stale_inputs`, `busy`, `blocked`, `expired`, `stale_epoch`, `invalid_evidence` or `retry_later`. No error grants authority. On uncertain transport status, query first and retry the original request unchanged. On an explicit stale response, refresh the exact selection. Never switch repositories or tasks silently.

`status` requires the protocol, operation, key and authenticated caller. A caller looking up a previous result also supplies its original request ID. For a pulse, authenticate the grant and check the version, then deduplicate by attempt, epoch and sequence. A delayed pulse cannot change task state.

`status` MUST distinguish the current decision from any `prior_result`. Return `input_hold` as a boolean, false when no hold applies. While a submission is held, include the invalidated resolution and reason. The status operation itself changes no rights. A due expiry observed during a read is a separate authority transition.

An HTTPS binding MAY expose a stable task resource for `GET` and command `POST`, plus a separate status view. For new ownership mutations, compare a strong `If-Match` validator for that same task resource and the corresponding `expected_version`. Keep live time, pulses and caller-specific history out of the stable representation. Never reuse a strong validator for different representation data. A stale precondition yields HTTP 412. Reconcile an already applied request via its recorded result. See [HTTP validators](https://www.rfc-editor.org/rfc/rfc9110.html#section-8.8.1). Issue comments may display decisions. Appending comments alone cannot grant exclusive ownership.

## Appendix B. Conformance cases

Run these cases against any proposed adapter. Tests use a synthetic clock in seconds. Each starts at time 0, state `ready`, version 0 and epoch 0, with a ten-second lease and a maximum lifetime of twenty seconds per grant. Attempts A and B deliberately use **the same authenticated worker identity**. All other inputs are valid and fixed. All submissions use one valid immutable fixture.

Each case is `[name, commands, expected_replies, final_state]`. Commands are `[op, attempt, request_id, expected_version, epoch?, seq_or_requested_expiry?]`. The harness supplies a valid fixed input resolution and all other required fields. Final state is `[state, version, last_epoch, current_attempt_or_null]`.

- `["tick", t]` advances to absolute time `t` and runs the expiry timer. Return `expired` if a grant closed, otherwise `unchanged`.
- `["elapse", t]` advances to absolute time `t` without firing the timer. Return `unchanged`. The next fresh command MUST detect a due expiry itself.
- Check stored requests before checking a new version. For new requests, materialize expiry, compare version, check the grant and evaluate the state as in Appendix A. Each expiry increments version once. A closed grant has no holder.

```json
[
["race",[["claim","A","c1",0],["claim","B","c2",0]],["granted","stale_version"],["leased",1,1,"A"]],
["retry",[["claim","A","c1",0],["claim","A","c1",0]],["granted","granted"],["leased",1,1,"A"]],
["reuse",[["claim","A","c1",0],["claim","B","c1",0]],["granted","id_conflict"],["leased",1,1,"A"]],
["pulse",[["claim","A","c1",0],["pulse","A","p1",1,1,1],["tick",10],["submit","A","s1",2,1]],["granted","observed","expired","expired"],["ready",2,1,null]],
["stale",[["claim","A","c1",0],["tick",10],["claim","B","c2",2],["release","A","r1",3,1],["submit","A","s1",3,1],["renew","A","u1",3,1,20]],["granted","expired","granted","stale_epoch","stale_epoch","stale_epoch"],["leased",3,2,"B"]],
["handoff",[["claim","A","c1",0],["submit","A","s1",1,1],["tick",12],["submit","A","s1",1,1],["claim","B","c2",2]],["granted","submitted","unchanged","submitted","busy"],["submitted",2,1,null]],
["renewal",[["claim","A","c1",0],["renew","A","u1",1,1,17],["tick",12],["renew","A","u2",2,1,22],["submit","A","s1",2,1]],["granted","renewed","unchanged","denied","submitted"],["submitted",3,1,null]],
["old-reply",[["claim","A","c1",0],["tick",10],["claim","B","c2",2],["claim","A","c1",0]],["granted","expired","granted","granted"],["leased",3,2,"B"]],
["wrong-attempt",[["claim","A","c1",0],["release","B","r1",1,1]],["granted","stale_epoch"],["leased",1,1,"A"]],
["wrong-epoch",[["claim","A","c1",0],["tick",10],["claim","B","c2",2],["release","B","r1",3,1]],["granted","expired","granted","stale_epoch"],["leased",3,2,"B"]],
["release-reclaim",[["claim","A","c1",0],["release","A","r1",1,1],["claim","B","c2",2]],["granted","released","granted"],["leased",3,2,"B"]],
["late-renewal",[["claim","A","c1",0],["tick",5],["renew","A","u1",1,1,14],["tick",11],["renew","A","u2",2,1,21],["tick",14]],["granted","unchanged","renewed","unchanged","denied","expired"],["ready",3,1,null]],
["lost-refusal",[["claim","A","c1",0],["claim","B","c2",1],["tick",10],["claim","B","c2",1]],["granted","busy","expired","busy"],["ready",2,1,null]],
["no-timer",[["claim","A","c1",0],["elapse",10],["submit","A","s1",1,1]],["granted","unchanged","stale_version"],["ready",2,1,null]]
]
```

The old-reply case is intentional. A replayed grant is a historical reply. Current status still belongs to B. An implementation that uses the reply alone to resume A fails conformance.

### Required integration checks

- Race 100 claims against one key and one version. Exactly one distinct attempt receives a live grant. Repeat with the authority restarted between committing and returning its reply.
- Give two repositories the same local task name and PR number. No evidence, grant or credit crosses the boundary.
- Change the contract after preview. The old request cannot begin work against a silently changed brief.
- Lose the network after local verification, then after remote creation. Show the distinction and reconcile the existing PR without duplicate submission or credit.
- Make two independently passing components disagree on a field. The combined candidate must fail. Move the target branch after a passing check and invalidate stale integration evidence.
- Give a fresh worker a follow-on task. It must succeed using the accepted interface without private session history. Report failure separately from the initial implementation result.
- Present an unapproved dependency to a strict clean-room worker. The worker must decline or quarantine the attempt. It cannot issue a clean-room receipt.
- With `src/main.js` permitted, reject changes to `src/Main.js`, `src/lib/main.js` and an unlisted rename destination. A literal `src/*.js` never authorizes `src/main.js`. Reject `src/../main.js` before dispatch.
- Revoke prerequisite X once during a lease and once during review. The old grant cannot submit. The submitted candidate remains reserved and cannot publish or be accepted while held. A replacement Y under the same contract still needs revalidation. A delayed notice for X cannot invalidate Y. Test a changed digest, duplicate notices and an independent task.
- Delay a remote creation until after an empty lookup. The adapter must keep it unresolved, reconcile the delayed result and record at most one acceptance and credit per eligible contributor.
- Run all required scenarios on the advertised build. Only the complete passing set qualifies. Repeat with one failure, skip, missing result, expired record, different build, changed destination or withdrawal. Each suppresses availability.
- Retry a committed refusal and a successful submission after restart. Compare complete replies and query current status separately. Reusing the same actor’s request ID on a different task returns `id_conflict`. A delayed pulse does not refresh activity.
- Replay a delivery event twice. It yields one observation. Include an abandoned milestone in the denominator. A local win alone cannot become a shared recommendation. Verify that a fresh project can find the reviewed index, recover the prior rule and decision, record a failed replication and restore the previous rule after a limit breach. Reject a mismatched record digest and suppress a withdrawn recommendation. A proposal that weakens its own evaluation cannot promote itself.
