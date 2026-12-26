# How to create a Swarm project

**A maintainer's guide** · [Swarm Project Framework](PROTOCOL.md#2-swarm-project-framework) · [Configuration reference](ADOPTING.md) · [Contributor instructions](../SWARM.md)

Start with one useful change a stranger can finish, a reviewer can judge and a user can try. A good first pilot ends when another person can take the next task without asking the first contributor how anything works.

This guide applies the [Swarm Protocol](PROTOCOL.md) to the current GitHub workflow. The example uses existing CLI fields. Keep design decisions, source approvals and planning estimates in reviewed project documentation. The draft's portable messages are examples for implementers. Do not add them to `project.json`.

**Choose a starting point**

- **Existing repository.** Ask the owner to select one issue. Use `swarm adopt owner/name --json` for a read-only preview, then [define the first outcome](#1-write-the-project-brief).
- **New project.** Build a runnable baseline with a test command and push it to a public GitHub repository. Then run `swarm adopt owner/name --open-pr` before you commit any file under `.swarm/projects`: setup refuses a repository that already has a project. It opens a [draft setup pull request](ADOPTING.md#open-a-setup-pull-request). Add your vision, first milestone and first task to that pull request. To practice, [try the local example](#2-build-a-one-task-pilot) in a separate directory before inviting anyone.
- **Already serving contributors.** Check [task dependencies](#3-plan-independent-work), [review capacity](#5-set-capacity-and-budget) and [release evidence](#7-prove-delivery).

## 1. Write the project brief

Use the first page of the repository or a linked design note. Fill in the right column for your project. A small library called Catalog is the running example.

| Decision | Catalog's first milestone |
| --- | --- |
| Who benefits and how? | A developer can render an empty category without checking for a missing list. |
| What will they be able to try? | Import `itemsFor` on Node 22 and call it with an existing, empty or absent category. |
| What stays out of scope? | Search, storage, UI changes and changing the format of existing lists. |
| Which interface stays stable? | `itemsFor(catalog, key)` accepts a Map of string keys to arrays. It returns the stored list when present. An absent key produces a fresh empty array without editing the Map. |
| Who decides? | The repository owner approves the scope. A second contributor reviews the exact change. A release evaluator checks an installed copy. Name those people and a backup before publishing. |
| What inputs are allowed? | This example uses original fixtures, the project's own code and Node built-ins. No new dependency or external reference code. |
| When do we stop? | One small task, one worker, one repair for a useful failure. Stop if a contract changes, the worker's cap is reached or review is unavailable. |
| How do we know it shipped? | Three scenarios on one build. Publish a link to that build and evidence, then confirm a new contributor can use the interface. |

Keep the repository index short. Link the interface, build commands, protected tests and release record. Let Swarm report live progress on the task issue. A contract change belongs in a reviewed update to the brief and fixtures.

### If the project needs a strict clean room

Before anyone claims a task, document the [source boundary](PROTOCOL.md#strict-clean-room). Separate people examining permitted behavior from implementers. Have a reviewer approve the independent specification, fixtures, dependency versions, input digests and allowed tools. Keep unapproved sources, caches and peer histories out of the workspace. Record which inputs were supplied to each attempt and who checked them.

A network-disabled test sandbox covers only verification. If you cannot control what the implementation agent reads, keep the task in draft. On suspected contamination, quarantine the change and work derived from it. Require independent clearance or a fresh start. This process cannot establish what a model saw during training.

## 2. Build a one-task pilot

Use a disposable directory for the example. It needs Git, Node 20 or newer and the [Swarm CLI](INSTALL.md). The sandboxed checks also need a supported sandbox with Node available. If you have a trusted Swarm checkout, you can replace `swarm` with `node /absolute/path/to/swarm/bin/swarm.mjs`. No GitHub write, agent session or API key is needed for the local exercise.

```sh
mkdir catalog-pilot
cd catalog-pilot
git init -q
mkdir -p src test .swarm/projects/catalog/tasks
```

Create the five files below in that directory. Keep the deliberate bug for the first test run.

### Baseline module and regression test

**`src/items.mjs`**

```js
export function itemsFor(catalog, key) {
  return catalog.get(key)
}
```

**`test/items.test.mjs`**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { itemsFor } from '../src/items.mjs'

test('existing categories return their stored lists, including empty ones', () => {
  const catalog = new Map([['books', ['Atlas']], ['music', []]])
  for (const key of catalog.keys()) {
    assert.strictEqual(itemsFor(catalog, key), catalog.get(key))
  }
})
```

### Project manifest

**`.swarm/projects/catalog/project.json`**

```json
{
  "name": "Catalog",
  "description": "A small library for category lookups.",
  "vision": "Developers can render any category with one lookup.",
  "paths": ["src/items.mjs"],
  "protect": ["test/**"],
  "verify": [
    { "name": "existing-categories", "run": "node --test test/items.test.mjs", "timeoutSec": 60 }
  ],
  "review": { "quorum": 1 },
  "limits": { "maxFilesChanged": 1, "maxDiffLines": 40, "claimsPerWorker": 1 },
  "replication": 1,
  "claimTtlMinutes": 90,
  "sandbox": { "image": "node:22-bookworm", "network": false },
  "milestones": [
    {
      "id": "safe-lookup",
      "title": "Safe category lookup",
      "benefit": "Developers can render categories that have no entries yet.",
      "tasks": ["missing-items"]
    }
  ]
}
```

The directory name `catalog` is the project ID. The limits fit this exercise. Recalculate them for real changes. Stage any required image or dependencies before offline verification. Pin the environment to a reviewed revision for a reproducible release.

### Task brief

**`.swarm/projects/catalog/tasks/missing-items.md`**

```markdown
---
title: Return an empty list for an absent category
status: draft
size: S
scope: must
outcome: Developers can render a missing category without an extra guard.
feature: Category lookup
paths: ["src/items.mjs"]
verify: ["node --test .swarm/projects/catalog/tasks/missing-items.test.mjs"]
---

## Goal

Update itemsFor in src/items.mjs. The catalog is a Map of strings to arrays.
Read test/items.test.mjs and the protected test beside this task.

## Acceptance

- For an absent key, return a fresh empty array on every call.
- Leave the Map unchanged.
- Preserve the original list for existing keys, including empty lists.
- Keep the public signature and use no new dependencies.
```

A task's `paths` **replaces** the project's allowed paths. Review it as a separate grant of scope. Protected paths still win. Only mark a task `ready` after its checks, scope, inputs and reviewer are settled. Omitting `status` defaults to `ready`.

### Protected acceptance test

**`.swarm/projects/catalog/tasks/missing-items.test.mjs`**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { itemsFor } from '../../../../src/items.mjs'

test('missing keys return independent empty lists without changing the map', () => {
  const catalog = new Map([['books', ['Atlas']]])
  const first = itemsFor(catalog, 'unknown')
  assert.deepEqual(first, [])
  first.push('temporary')
  assert.deepEqual(itemsFor(catalog, 'unknown'), [])
  assert.deepEqual([...catalog], [['books', ['Atlas']]])
})
```

### Prove the check can fail

Run the following commands from `catalog-pilot`. The manifest and regression test should pass. The last command should fail because the function returns `undefined`. An import error or missing runtime would mean the fixture itself needs fixing.

```sh
swarm lint
node --test test/items.test.mjs
node --test .swarm/projects/catalog/tasks/missing-items.test.mjs
```

In this disposable exercise only, replace the return line with `return catalog.get(key) ?? []`. Run both suites together, then check the project's actual sandbox configuration.

```sh
node --test test/items.test.mjs .swarm/projects/catalog/tasks/missing-items.test.mjs
swarm verify --project catalog --task catalog/missing-items
```

Expect both behaviors to pass. Confirm that Swarm reports **two steps**. With only `--project catalog` it checks just the baseline. If the sandbox cannot start, fix the environment before launch. Direct Node tests are useful for these five trusted files. Review volunteer code using the project's isolated verifier.

For a real task, keep the trial solution out of the setup change. Commit the passing baseline, manifest, draft and protected failing example together. Make the new acceptance check mandatory for that task. When it lands, include it in future regression runs. Making that check mandatory for every task before the fix would block unrelated work.

## 3. Plan independent work

For a larger project, write one end-to-end scenario before making a backlog. Trace it across modules. Publish the smallest interface that allows two consumers to proceed independently. Give one task responsibility for each unsettled decision, even if it touches several files.

Suppose Catalog is adding a web page and a command line tool. The following is a planning example for a later milestone. Expand the project's scope through review before creating these tasks.

| Task | `after` in the task file | What proves it can land? |
| --- | --- | --- |
| `missing-items` | Omit | The protected library test and old regression suite pass. |
| `empty-page` | `["missing-items"]` | The page shows an empty state without a crash. |
| `empty-cli` | `["missing-items"]` | The CLI prints an empty list and exits successfully. |
| `compare-results` | `["empty-page", "empty-cli"]` | The same known and unknown categories give the expected behavior in both consumers on one build. |

The middle tasks can run together. If both need to redefine a missing category, settle that question in the library first. A shared data file that both tasks read is usually harmless. Two different files that assume different meanings for a value are a real conflict.

Before opening the next set of tasks, check for missing predecessors, cycles, competing interface changes and overlap with pending PRs. Use local task IDs in `after`. For a dependency in another repository, pin the accepted version and fixture in the consuming project. Keep the consumer in draft until that version is available.

A useful test for task size is whether one reviewer can reproduce the behavior, inspect the change and explain its effect on callers. Keep tests and essential documentation with the behavior. Split unrelated changes. A 150-line target can trigger a second look, but a correct deletion can finish a task.

## 4. Publish and run the first contribution

1. **Get the owner's agreement.** Confirm the repository, branch, issue, editable paths, required reviews and source rules. Agree on a response window and escalation contact. Use [reviewer targets](ADOPTING.md#offer-a-response-target) only with the reviewer's consent.
2. **Prepare the repository.** Add a short [start-here link](ADOPTING.md#give-contributors-a-starting-point) to the README and agent instructions. To add the project file and the three GitHub workflows, an administrator runs `swarm adopt owner/name --open-pr`, which opens a [draft setup pull request](ADOPTING.md#open-a-setup-pull-request). After you merge it, run `swarm adopt owner/name --require-checks` to make the checks required on the default branch. If the repository already has a project, add the workflows by hand: configure [base-owned CI and branch protection](ADOPTING.md#set-up-ci). Protect the tests, helpers and rules making the decision. Keep unapproved work in draft.
3. **Review and activate.** Confirm that a clean checkout passes baseline verification and that the intended fix alone passes the new check. Review the task and protected test together. Set `status: ready` through the owner's normal PR process. A ready task may be picked up automatically as soon as it is published.
4. **Sync the board.** After merge, an authorized maintainer runs `swarm sync --repo owner/name`. This writes to GitHub. Confirm that the task issue points to the intended repository and revision.
5. **Ask a volunteer to preview.** For a repository that has published the example task, the selection command is `swarm first --repo owner/name --task catalog/missing-items`. Replace the repository and task with the actual values. Previewing reserves nothing. The separate start command can spend quota, post activity, create a fork and open a PR.
6. **Observe the handoff.** Confirm the claim before editing. Keep one activity update current using [the host instructions](../SWARM.md). A progress update does not renew the claim. If competing work appears, stop the later attempt and coordinate through the maintainer. The GitHub board cannot provide the draft's atomic guarantee.
7. **Review the exact result.** Check the diff, receipt, protected tests and combined behavior with the current target. Apply [the target's review rules](ADOPTING.md#review-and-merge). Never rebase or amend signed work in place. If a conflict changes the candidate, follow the target's resubmission process and repeat affected checks.

### When work stops

| Symptom | Maintainer response |
| --- | --- |
| Agent goes quiet | Check the claim and open submissions. Let a live claim expire or have its holder abandon it. A stale status alone is inconclusive. |
| Same check fails again without new information | Pause automatic retries. Record a short reproducer, check ID and question. Fix the fixture or split the task if needed. |
| Local verification passes but the PR is missing | Look for an existing branch, PR and matching head before retrying. Report the result as held or unconfirmed until the target confirms it. |
| Review queue exceeds the agreed response time | Route review to an eligible backup. Reduce starts for that queue and keep independent work moving. |
| A merged task breaks an older behavior | Pause dependents, reproduce on the integrated branch, revert or repair through review and keep the failure as a regression test. |

## 5. Set capacity and budget

Pick a planning interval such as one day. Limit **new starts** to the smallest number of free volunteers, independent ready tasks, affordable attempts and remaining review or integration slots in that interval. Reserve capacity for fixes and subtract existing commitments first. Each volunteer's local allowance is an additional hard limit.

For example, 12 volunteers are free, six tasks are independent, eight attempts fit the remaining budget and reviewers can handle four changes today. Two submissions are already waiting. That leaves **two new starts**. Direct other qualified volunteers to review or let them stop.

Compare similar, previously unseen sets of outcomes with one worker and then more. First keep total spend fixed. Then compare what each group can deliver by the same deadline. Record failed attempts, reviewer minutes and regressions in both trials. Expand only if accepted outcomes improve without exceeding the agreed budget and review limits.

### Calibrate the forecast

| Planning question | Evidence to collect |
| --- | --- |
| How much work fits in an attempt? | Group by task type. Record the fraction accepted on the first attempt, repairs and time to an independently reviewed result. |
| What does an outcome cost? | Sum usage across successful, abandoned and failed attempts, including verification and review. Divide by accepted outcomes. Track human effort separately. Name the pricing basis and count cache reads consistently. |
| Can we use 10–20 workers? | Measure the width of the ready queue and the number of changes reviewers actually clear. Increase in steps, watching wait time, rework and throughput. |
| When can we deliver beta or parity? | List remaining scenarios, dependencies, supported environments and exclusions. Estimate each class from pilot runs, schedule around dependencies and review, then publish likely and conservative dates with the assumptions. |

[Anthropic's compiler project](https://www.anthropic.com/research/building-c-compiler) used 16 agents, roughly 2 billion input tokens, 140 million output tokens and just under $20,000 for about 100,000 final lines. That works out to roughly 21,400 total tokens per final line, a 14.3 to 1 input/output ratio and about $0.20 per line. Those numbers come from the same run. They do not establish a general 15,000–21,500 token range or a price for future work.

Treat a 40,000-line seed and a 350,000-line first stage as size scenarios. Forecasts of 1,100–1,800 agent-hours to beta and 2,300–4,100 to parity need a specific scope and local samples. State whether parity includes beta. Until then, mark effort unknown. Dividing total agent-hours by headcount ignores serial dependencies and waiting. See [forecasting](FORECAST.md) for what the current dashboard measures.

## 6. Open participation

One task can establish a pilot. Before requesting a public listing, have at least three small unfinished tasks, consenting reviewers and a real fork contribution from someone without push access. In the owner's checkout, substitute the actual project, repository and number of reviewers.

```sh
swarm readiness --project catalog --reviewers 2
swarm verify --project catalog
swarm pilot --repo owner/name --project catalog
```

The one-task example intentionally falls short of public listing readiness. Readiness inspects configuration. Check the live board separately, test the actual task checks and confirm that a reviewer responded. Include owner opt-in, the fork PR, checks, independent review and merge evidence in the [listing proposal](ADOPTING.md#before-a-public-listing). The target repository keeps its own backlog, permissions and merge decisions.

## 7. Prove delivery

Give one evaluator the published build and the promised scenarios. For Catalog, install that exact build in a fresh environment. Check that a known category returns its original list, an existing empty category preserves its list, and a missing category returns a fresh empty array without altering the map. Record the result for each scenario and link the evidence.

### Optional public delivery record

The following is a **pending** example. Add the `delivery` object inside the `safe-lookup` milestone before opening a real delivery promise. Replace every example value with agreed details, including a real HTTPS destination and dates with time zones.

```json
{
  "delivery": {
    "audience": "Developers using Catalog on Node 22",
    "evaluator": "catalog-release-reviewer",
    "url": "https://example.org/catalog",
    "openedAt": "2026-12-14T17:00:00Z",
    "targetAt": "2026-12-21T17:00:00Z",
    "scenarios": [
      "A populated category returns its stored list.",
      "An existing empty category returns its stored list.",
      "A missing category returns a fresh empty list without changing the map."
    ]
  }
}
```

After the evaluator runs all three scenarios, add `delivery.verification` with the same `evaluator` and `url`, one exact `build`, a public HTTPS `evidence` link, `verifiedAt` and three `results`. Each result names the exact `scenario` text, that same `build` and a boolean `passed`. The [validator](../src/delivery.mjs) checks the record. It cannot perform the evaluation. Availability requires complete scope and three passing results. Set `withdrawn` inside `delivery` if the build becomes unavailable. Keep the original promise and credit intact.

For **beta**, define the user journeys and supported environments that must work, and list known limitations. For **parity**, freeze a reference version and a matrix of observable behaviors, fixtures, tolerances, results and explicit exceptions. A new promise gets a new milestone. Neither stage follows from a percentage of lines written.

Close the loop with contributors. Show the merged change, the released build and what a user can now do. Have a fresh worker extend the public interface without the original conversation. Record whether the owner selects another issue. That is practical evidence that the project can keep growing.

### Opt-in retained acceptance checks (local Git board)

A project whose task checks describe durable behavior can set
`"retainAcceptedChecks": true` in its project manifest. The verified receipts
already accepted on the pinned default-branch base activate each completed
task's current, maintainer-authored verification commands for later tasks.
Commands embedded in receipt text are never executed. The host deduplicates
retained commands when their command and timeout match an existing check.
Keep accepted task definitions and their test files protected; a missing
definition or invalid receipt fails closed. This does not turn coverage into
a proof of correctness, and a project with transient migration checks should
not enable it until those checks are made durable.

For opted-in local Git boards, merge additionally verifies the combined
candidate against the latest default-branch contract and accepted checks
before publishing it. Publication checks the expected base and exact tree;
a stale base, conflict or failed check leaves main unchanged. The GitHub
REST merge adapter does not enforce an atomic expected base/tree transition,
so opted-in CLI merges wait and the Swarm PR CI path refuses head-only
certification. A required GitHub merge-queue integration check is separate
work; this does not itself configure GitHub branch protection. Retention
uses signed receipts on the trusted default branch, not maintainer-only
completion flags; maintainer edits to task definitions remain trusted.
The guarantee is for the opting-in project, not unrelated projects with
overlapping paths; use disjoint project scopes. The branch transaction pins
the submission and default branch, not concurrent review-ref changes. Reviews
are rechecked immediately before publication but not atomically locked. This feature is not a
milestone release certificate.
