# Swarm PRD · A reputation ladder for technical advice

**Proposed · Off by default · Maintainer pilot**

When two people offer plausible fixes, whose idea should a maintainer test first?
Give more weight to someone who has repeatedly solved that kind of problem.
Let a better demonstration change the answer immediately.

**The decision to make** is whether to pilot a private **What to test first** view
for one GitHub issue or pull request at a time. The goal is to find a useful next
step with fewer wasted experiments. A person's experience can change one
recommendation. It gives them no extra approvals.

## A frame drop in a 3D game

The game misses its frame budget when the camera enters a town. The maintainer
selects **3D games → rendering** and records two feasible experiments with similar cost.

| Advice in arrival order | History verified for this question | What Swarm does |
| --- | --- | --- |
| Jo suggests lowering shadow resolution and measuring GPU time. | One unrelated GitHub change. | Keeps this experiment visible as the alternative. |
| Sam suggests batching buildings and measuring draw calls and frame time. | Six rendering outcomes across three games over nine months, three independent validators, two changes in separate shipped games, latest outcome last month. | Suggests testing batching first and links the evidence. |

Now Jo supplies a capture and the maintainer reproduces the slowdown with shadows
on and its disappearance with shadows off, holding the scene and build fixed.
**Jo's result comes first.** It narrows the cause even if lowering resolution turns
out to be the wrong fix. If the next question concerns multiplayer replication,
Sam's rendering experience gives no advantage.

## What the maintainer sees

1. **Frame the question.** Open the issue or PR in the maintainer's local view.
   Pick one capability, target revision, acceptance measure and a group of
   alternatives of comparable risk, urgency and cost. Record the failure each
   experiment should reveal. Split rendering and
   networking into separate decisions. Never use this view to reorder issues.
2. **Assess the advice first.** Record a short claim, source reference and evidence
   class per alternative with names and history hidden in this view. Keep the
   original thread available. Someone who has read it may recognize the author.
   Collapse repeats into the earliest claim. Endorsements add no weight.
3. **Reveal the recommendation.** Show the original first choice alongside any
   promoted choice, the reason for the change and **Show all**. Selecting
   **Why this suggestion?** opens the capability, qualifying work, dates,
   validation and release links, exclusions and rule version. Never label an
   unknown contributor a beginner.
4. **Decide and learn.** Keep the suggestion, choose another or defer. Record the
   test, result and optional reason for overriding. New evidence, edited claims
   or a new head require reassessment. Selection, agreement and being shown
   first never earn reputation.

The first pass in the game example would produce this recommendation.

> **Try batching buildings first**
>
> Both ideas predict a measurable change. Sam has six verified rendering
> outcomes, including two shipped changes. **See evidence**
>
> **Also test** — Reduce shadow resolution and compare GPU time.
>
> **Use original order** · **Show all** · **Report a mistake**

### Exactly how much weight experience gets

| Class | Assign before revealing experience | Ordering |
| --- | --- | --- |
| 2 · Reproduced | An independent check on the target confirms a relevant observation. Link the steps, expected and observed result. | First. Conflicting results stay together for reconciliation. |
| 1 · Testable | A specific mechanism or trade-off, a feasible check and an outcome that would count against it. | Eligible for one promotion if class 2 is empty. |
| 0 · Open | An opinion without a discriminating check, or insufficient context. | Keep visible and ask what would settle it. |

Start with descending class, then earliest submission time and stable source ID.
If the first class is 1, move the earliest class 1 claim with the highest matching
rung to the front. Leave every other claim in its original relative order.
Otherwise keep the baseline. The baseline leader always remains in the first two.
No votes are summed. Ten accounts repeating a claim cannot raise its priority.

A disputed class, uncertain scope or incomplete lookup keeps the baseline for the
whole decision. A contributor who declines to share history participates normally
with no bonus. A reproducible safety concern goes straight to the project's
existing escalation process, outside this comparison.

## How someone climbs the ladder

The project owner reviews a small versioned map of capabilities and examples
before the pilot. For rendering, shader changes, frame captures and GPU regression
tests can qualify. A translation in the same game belongs to localization. File
paths and repository topics suggest candidates. A maintainer must confirm the
relationship to the actual change. No automatic transfer from a parent category,
neighboring specialty, shared language or popular repository.

Compute the highest satisfied row for **one GitHub account and one capability**
as of the decision. Only prior outcomes within 1,095 days count. Use UTC elapsed
days and inclusive boundaries. These are pilot thresholds to test.

| Rung | Minimum evidence | Effect among testable ideas |
| --- | --- | --- |
| 0 · No bonus | No qualifying evidence available. | Baseline order. |
| 1 · Relevant experience | One independently validated outcome. | Wins a tie against 0. |
| 2 · Repeated experience | Three outcomes spanning at least 90 days, two distinct validators and an outcome within 365 days. | Wins against 0–1. |
| 3 · Shipped experience | All of rung 2, six outcomes spanning at least 180 days, three distinct validators and two different outcomes in two distinct verified releases. | Wins against 0–2. Further volume gives no advantage. |

Two games can supply the two releases. Two milestones shipped to users of one
engine also qualify. Use the first verified delivery of each outcome, deduplicate
mirrors and require a build or release record tying the accepted work to that
delivery. A tag alone is insufficient. Without recent work a record falls to
rung 1 while qualifying outcomes remain. Private work, career breaks and gaps in
GitHub coverage say nothing about ability.

## What counts as a successful contribution

A contributor confirms control of their GitHub account through sign-in, opts in
for a named target project and nominates public GitHub links. Match the signed-in
account to the PR, review or attributed finding. A maintainer verifies any
co-author's specific role. Start with at most 12 nominations per account and
capability to bound review effort. Contributors can replace a nomination.
This is a selected portfolio, so never present a success rate or a probability
of being right.

| Route | Required evidence |
| --- | --- |
| Implementation, test or technical design | A merged PR, the person's identifiable contribution and an independent check that the intended behavior or acceptance criterion was met. |
| Review or diagnosis | A specific finding made before the fix, independent reproduction and a link to the accepted correction or regression test. An approval alone earns nothing. |
| Swarm-assisted work | The same evidence as above plus a traceable human decision, such as isolating a failure or designing the accepted test. Donating quota or signing a receipt alone earns no expertise. |

A target maintainer other than the nominee checks attribution and scope. For
each outcome, record one independent validator, the first eligible person who
confirmed the result with evidence. Require a recognized source maintainer or
a target maintainer who independently reproduced it. Exclude the nominee,
co-authors, bots, self-approval, reciprocal endorsements and known shared control.
A self-merge by itself is insufficient. A solo developer can bring a runnable
case for independent validation. If no independent check is available, keep it
pending without delaying the contribution.

Use the time the last required evidence became available for that outcome,
excluding later portfolio import and optional release proof. A fresh import
cannot refresh old work. Ignore future events. Count each underlying result
once per person and capability across commits, split PRs, backports, forks,
receipts and repeated reviews. Different people may each demonstrate distinct
roles in that result. A confirmed withdrawal or invalidated result removes the
entry. A disputed attribution pauses its use pending independent review.

## Data boundaries and failure behavior

- **Read only.** Resolve nominated links through GitHub's [pull requests and files](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files)
  and [reviews](https://docs.github.com/en/rest/pulls/reviews#list-reviews-for-a-pull-request)
  APIs. Verify public visibility, numeric account and repository IDs, merge
  revision, review target and paginated completeness. Compare file totals with
  the PR because GitHub limits file listings to 3,000. Never execute nominated
  code or pass external comments to agents.
- **Store locally.** The pilot maintainer keeps a restricted record of consent,
  target project, account ID, capability and map version, canonical outcome ID,
  role, source IDs and revisions, validation reference, dates, optional release
  ID and state. Store links instead of raw diffs or profile copies. Keep a
  separate decision record with the baseline, proposed order, rule version,
  evidence references and result. No public score, board badge or central index.
- **Refresh before use.** A timeout, rate limit, unresolved identity, truncated
  response or unavailable consent record suppresses the entire comparison bonus.
  Show why and allow retry. A confirmed private or deleted source is removed
  before recomputing. Never infer identity from a handle, email, worker key or
  model name. Two GitHub accounts can still belong to one person.
- **Give contributors control.** Show the purpose, audience and retention period
  before opt-in. Offer a private correction or removal route to the pilot owner.
  Suspend disputed records immediately. A second maintainer resolves corrections
  within seven days or the record stays excluded. On withdrawal stop using the
  data immediately and purge it and identifying decision links within seven days.
  Expire pilot records after 90 days unless renewed. Retain only anonymous totals.
  Follow [GitHub's rules on information use and privacy](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies).

## Where this fits in Swarm

Keep this view separate from [issue intake](EMPTY-QUEUE-INTAKE.md), task
selection, claims, permissions, credit and [model scorecards](../src/scorecard.mjs).
The [review rules](REVIEW.md) still govern every approval, rejection, owner
exception and quorum on the exact revision. Preserve [independent review](../src/dispatch.mjs).
Never expose the recommendation to a review agent or write it back to GitHub.

Two existing examples explain the boundary. [PR #12](https://github.com/serg1210/swarm/pull/12)
used a second key on the owner's account. That cannot establish independent
validation. [PR #14](https://github.com/serg1210/swarm/pull/14) changed adoption
documentation. A merge in the same repository does not demonstrate experience
with the sandbox. The [duplicate receipt replay in #393](https://github.com/serg1210/swarm/issues/393)
is a reason to avoid using ledger totals as evidence.

## Pilot and decision to ship

1. **Offline checks.** Implement the rule as a pure function over reviewed
   fixtures. Include the cases below. Verify that switching it on or off gives
   identical claim, review, merge, credit and agent inputs. Any difference blocks
   a pilot.
2. **Shadow evaluation.** For 30 consecutive eligible decisions in consenting
   projects, freeze the capability, nominations and evidence at decision time.
   Hide the recommendation. Measure coverage, ranking changes, disputed matches
   and maintainer minutes including verification. Inspect misclassifications
   before freezing a version for a fresh trial. Never tune on the trial cases.
3. **Paired trial.** Pre-register 100 new decisions over at most 90 days with at
   least two comparable testable alternatives and no reproduced result. Commit
   the hypothesis, check and budget for each before revealing identities. Compare
   the baseline and ladder on the same snapshots. Test both first choices under
   equal conditions when they differ. An independent evaluator blind to rank
   marks a first choice useful only if it identifies a confirmed cause or meets
   the pinned acceptance measure within budget. Count a shared pick once for
   both. Keep fallbacks and failed experiments in the denominator.
4. **Decision.** Require at least 10 additional useful first choices per 100,
   the lower bound of a paired 95% bootstrap interval above zero, and no more
   than five extra median maintainer minutes per decision including portfolio
   review. Resample whole issues or PRs together to keep related
   decisions paired. Report wins, losses, ties, coverage, verification cost and
   seven-day reversals. Among decisions with a no-bonus testable suggestion,
   measure the share showing at least one such suggestion in the first two.
   Allow at most a five percentage point drop against baseline and require
   at least 20 such decisions. Missing outcomes, insufficient samples or an
   inconclusive result keep the feature off. Repeat in another project before
   recommending it widely.

The pilot owner funds the extra experiments separately. Follow the
[protocol's improvement process](PROTOCOL.md#11-recursive-self-improvement).
Stop immediately for unauthorized disclosure, a displaced reproduced finding
or a changed review decision in the policy checks. Disable the view, restore
baseline ordering and review affected decisions. No repository migration is needed.

### Acceptance examples

| Input | Expected outcome |
| --- | --- |
| One unrelated change, hundreds of commits outside scope or no public portfolio | Same baseline treatment. No negative label. |
| One independently confirmed shader fix split across 80 commits and copied to a fork | One outcome, rung 1. |
| Three rendering outcomes aged 0, 45 and 90 days, two validators | Rung 2. At an 89-day span, rung 1. |
| Six outcomes spanning 225 days, three validators, latest 30 days ago, two releases of one engine | Rung 3. If both release links refer to the same fix, rung 2. |
| Same history, newest evidence 366 days old | Rung 1. All older than 1,095 days gives no bonus. |
| A newcomer reproduces a defect that a specialist dismisses | Reproduction first. No automatic verdict or change to approval count. |
| Two conflicting hypotheses at the same rung | Earlier claim first. Both visible. |
| A selected source times out or a reviewer disputes the capability | Entire comparison returns to baseline with an explanation. |
| A contributor withdraws consent | Remove the bonus immediately, purge identifying records on schedule and leave earned project credit intact. |

## Research and three design revisions

**1. What does GitHub activity measure?** The first design ranked people by
contribution count. In a synthetic example, 400 unrelated changes, 100 game
translations and 80 commits for one fix all beat 18 commits covering six rendering
outcomes. A game repository label still gave the translator credit for rendering.
Using distinct relevant outcomes instead produced 0, 0, 1 and 6.

[GitHub's contribution graph](https://docs.github.com/en/account-and-profile/concepts/contributions-on-your-profile)
has visibility gaps. [SPACE](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/)
explains why activity alone is inadequate. [GitHub reviewer suggestions](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/requesting-a-pull-request-review)
and [RevFinder](https://sel.ist.osaka-u.ac.jp/lab-db/betuzuri/archive/978/978.pdf)
use local history to find possible reviewers. Predicting who reviewed a file
does little to establish whose advice was right. Use locality to find evidence
and leave out followers, stars, streaks, lines changed and account age.

**2. Can someone manufacture experience?** Counting matching PRs let 100 copies
or 50 unchecked self-merges beat six independent outcomes. Requiring multiple
repositories excluded a long-serving engine contributor. Nine synthetic cases
tested the revised ladder. Copies collapsed to one, unchecked self-merges
earned zero and both deep and cross-project experience reached rung 3.

[Bosu, Greiler and Bird](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/bosu2015useful.pdf)
found prior file experience often accompanied more useful comments, with little
support for rewarding each additional edit. [Kubernetes](https://github.com/kubernetes/community/blob/main/community-membership.md)
distinguishes reviewing from approving. Cap the benefit and keep authority
separate. Validator diversity raises the effort needed to manipulate the ladder.
Collusion and unequal access to reviewers remain risks.

**3. What if the expert is wrong?** [Ford and colleagues](https://denaeford.me/papers/beyond-ICSE-SEIS-2019.pdf)
observed reviewers paying attention to social cues. Hide history during the
initial assessment and limit its effect afterward.

For four claims in fixed arrival order, each has three evidence classes and four
possible rungs. Across all 12⁴ = 20,736 combinations, sorting by rung alone with
arrival-order ties put weaker evidence first in 11,520 cases. The revised rule
kept the strongest class first, the original leader in the first two and all
unpromoted claims in relative order in every case. These counts check the
ordering logic. They cannot predict real-world accuracy or validate the rung
thresholds.

<details>
<summary>Reproduce the ordering check with Node.js</summary>

The input order breaks ties. Each claim has an evidence class and a rung.
This checks the proposed rule on synthetic inputs only.

```js
const assert = require('node:assert/strict')
let weakerFirst = 0
for (let n = 0; n < 12 ** 4; n++) {
  const claims = Array.from({ length: 4 }, (_, i) => {
    const code = Math.floor(n / 12 ** i) % 12
    return { i, evidence: Math.floor(code / 4), rung: code % 4 }
  })
  const byRung = (a, b) => b.rung - a.rung || a.i - b.i
  const base = [...claims].sort((a, b) => b.evidence - a.evidence || a.i - b.i)
  if ([...claims].sort(byRung)[0].evidence < base[0].evidence) weakerFirst++

  const pick = base[0].evidence === 1
    ? base.filter(c => c.evidence === 1).sort(byRung)[0]
    : base[0]
  const result = [pick, ...base.filter(c => c !== pick)]
  assert.equal(result[0].evidence, base[0].evidence)
  assert(result.slice(0, 2).includes(base[0]))
  assert.deepEqual(result.slice(1), base.filter(c => c !== result[0]))
  if (base[0].evidence !== 1) assert.deepEqual(result, base)
}
assert.equal(weakerFirst, 11520)
```

</details>
