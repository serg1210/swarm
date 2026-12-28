# One click to a verified contribution

**Swarm core · v1.5 proposal · revision 4 · pilot decision**

[Role checks #536](https://github.com/serg1210/swarm/issues/536) · [One-click launch #152](https://github.com/serg1210/swarm/issues/152) · [Public launch](https://github.com/serg1210/swarm/milestone/1)

A volunteer should see what their spare quota will buy, click once on a connected computer and watch the chosen agent work on that exact task. A maintainer should be able to accept the resulting change without explaining the task twice.

**Recommendation.** Give one worker a brief with up to three testable perspectives. Open that brief on the first click and run it in Claude Code or OpenAI Codex. Keep independent QA, signed credit and the volunteer’s spending controls. Start with five newcomers before expanding access.

| Launch bet | How it earns another contributor | How it saves quota | Minimum gain to test separately |
| --- | --- | --- | --- |
| A · Checks by role | A newcomer sees a useful outcome and a concrete finish line. Fewer first PRs stall in review. | Catch missing behavior while the task is still a draft. Avoid three agents rereading the repository. | 10 more first verified contributors per 100 invitations and 10% more retained production lines per million tokens |
| B · Open and run | A volunteer sees their own agent start without pasting instructions or guessing whether a click worked. | Stop stale work before dispatch and suppress repeat starts when feedback is slow. | The same two gains, plus 15 percentage points more confirmed starts within two minutes |

These are proposed decision thresholds. We have no measured uplift yet. A feature that improves clicks alone does not earn rollout.

## What changes from today

The [core vision](../.swarm/projects/core/project.json) is to turn spare quota anywhere into verified open-source work with no volunteer effort. The volunteer makes one informed decision. Swarm handles the rest.

- **Task writing.** [Protocol §§1–2](PROTOCOL.md) defines authority, reviewers and evidence for acceptance. The [guide](PROJECT-GUIDE.md), [template](../src/task-template.mjs), [linter](../src/lint.mjs) and [plugin instructions](../plugin/skills/swarm/SKILL.md) do not require these three perspectives. The [worker](../src/worker.mjs) already reads the task body. Add the criteria there once.
- **Launch.** [#152](https://github.com/serg1210/swarm/issues/152) already owns one-click starts. [Setup return](https://github.com/serg1210/swarm/pull/526) landed. The [CLI](../src/cli.mjs) pins a task pair to its preview, but a connected device selects the revision after the click. [Today’s page](../site/join-confirm.mjs) can infer activity from a claim. Bind consent earlier and confirm actual runner activity. Reuse the task panel, coordinating with [#531](https://github.com/serg1210/swarm/pull/531).
- **Baseline at [2559f17](https://github.com/serg1210/swarm/tree/2559f179ad38e3efaeb42a4111379a780e62c8d8).** All seven core v1.4 receipt files present record zero input and output tokens. The [benchmark issue](https://github.com/serg1210/swarm/issues/333) explains the shell measurement gap. The plugin snapshot check also reports 33 differing files, including the template and linter. Neither a historical efficiency claim nor plugin parity is established.

## A · One worker, up to three perspectives

**The writer owns the definition of done.** Pick the highest applicable row. Supply a one-line `outcome` naming the beneficiary. Put the profile and checks in the existing task body. A volunteer never recruits a team or chooses a persona.

| Profile | When to use it | Required checks | Example |
| --- | --- | --- | --- |
| internal | No intended change to observable user behavior | Engineering | Deduplicate an internal read |
| behavior | A result, rule or default changes | Engineering + Product | Count a weekly-only quota window correctly |
| interaction | A user-facing flow changes navigation, choice, status or error recovery | Engineering + Product + Design | Refresh an outdated task preview |

**Example for the task writer**

```md
## Acceptance
Profile: interaction
- [Engineering E1 | task-1] Two tabs starting the same selection dispatch one worker.
- [Product P1 | review] Take the task elsewhere before clicking. Confirm no substitute starts.
- [Design D1 | review] Refresh by keyboard. Focus lands on the new title and the changed state is announced.
```

Use one tagged line per required perspective with a unique ID. Engineering names a protected task check. Product and Design name a protected check or an explicit reviewer action and expected result. Keep other necessary regression tests. A role label by itself earns no credit.

**Proposed core publication rule.** Start advisory in the pilot. Once adopted, the publisher MUST reject new, revised or promoted ready core code tasks without an outcome, valid profile, matching roles and resolvable evidence. Include omitted status (defaults to ready), inherited code paths, hand-authored tasks and [issue drafts that emit ready files](../src/issue-tasks.mjs). Compare against the trusted base. Leave incomplete drafts editable, unchanged tasks runnable and historical receipts untouched. Documentation-only work and other repositories stay outside this pilot.

Give the writer a repair instruction, for example “Interaction needs Design. Add a keyboard or recovery check with an expected result.” A maintainer rejects a misleading profile, filler or contradictory checks. The independent reviewer records each manual ID and result on the submitted commit. A failed check blocks acceptance. Perspectives grant no approval rights and never replace quorum.

**Distribution.** Update the proposed rule in [PROTOCOL](PROTOCOL.md) as a core pilot, the [author guide](PROJECT-GUIDE.md), [adoption example](ADOPTING.md), CLI template, import and automated draft paths. Preserve identical criteria once in CLI, connector, shell and review. A maintainer updates the protected plugin instructions and example, rebuilds its snapshot, runs `node scripts/build-plugin.mjs --check` and repeats one valid and one invalid case through the installed plugin. Record effective version and command path locally. Keep hard enforcement off until parity passes. No change to the model review prompt.

## B · One consent click opens the task and starts work

**Example on a connected computer**

> **Keep the chosen task after setup**<br>
> serg1210/swarm · core/example · revision abc1234 · Codex<br>
> Return to the same task after sign-in. Two tabs must start only one run.<br>
> One attempt · 30-minute limit · Uses your quota. May create a fork, post progress and open a public PR under your GitHub account.<br>
> **Agree and run once with Codex**　 View task and checks

1. **Choose.** A shared link opens a specific task. First visit shows setup for the selected runner and returns to that task. Mobile, unsupported or disconnected users get a preview and a safe desktop link. Opening a link, pairing or refreshing never authorizes work.
2. **Preview.** The paired host reads the approved repository and returns a free, read-only preview before enabling Start. Include the outcome, role checks when present, editable paths, sandbox, actual time or spending limits, account and public effects. Show the legacy goal when tags are absent. No model call, claim or public write for preview.
3. **Click.** Open the readable task prompt in the panel immediately, label the selected runner and show “Checking availability”. Recheck identity, revision, prerequisites, availability, sandbox, access and quota. Use the existing one-attempt flow. After winning the claim, the host sends that task body with Swarm’s rules directly to the selected local CLI. No copying or second Send. The displayed brief excludes private host context. Desktop chat prefill is outside the automatic path.
4. **Follow.** Distinguish received, claimed, running, checking, submitted, verified PR and merged. Only a genuine response from this attempt’s task process means running. Use the first non-synthetic Claude assistant response or Codex model work event as it arrives. Exclude quota probes, process startup, HTTP 202, tab focus and old claims. Link only the matching repository and PR. Verify the latest head again after updates. Merged credit requires the matching merge and valid signed receipt.

| Failure | Required behavior |
| --- | --- |
| Two tabs, double-click or lost reply | The host coalesces separate authorizations for the same device, account, repo ID, task and base before paid preflight. Return the existing attempt even after the busy flag clears. A retry needs a known terminal failure, fresh preview and explicit consent. |
| Different base, runner, limits, account, taken task or expired approval | Invalidate the short-lived, single-use approval. Display the reason and offer a fresh preview. Never switch tasks or providers silently. |
| No runner evidence after 60 seconds | Say “Start unconfirmed. Check your terminal.” Reconcile through a read-only, attempt-bound local status channel that survives consumption of the start link. No automatic retry. |
| Sign-in, quota, sandbox, permission or check failure | Name the failed step and one recovery action. Release an unsuccessful claim through normal handling. Keep a held submission recoverable without rerunning. Older clients retain manual preview. |

Preserve origin, host and pairing validation. A browser supplies a selection, never instructions or shell arguments. The host binds the approval to the selection, revision, runner, account, limits and expiry. Render repository text as inert text. Keep prompts, private links, local paths, credentials and transcripts out of shared URLs, public progress and measurement. Local deduplication cannot guarantee exclusivity across computers. Preserve claim checks and track [authority work](https://github.com/serg1210/swarm/issues/334) separately.

## Launch decision and measurement

**First five.** Use [#127](https://github.com/serg1210/swarm/issues/127) with five distinct small tasks and independent review coverage. Include both providers and an unpaired first visit. Require four unaided previews, three verified PRs and two independent merges within 24 hours of verification. Track an outside maintainer explicitly requesting another issue within seven days. Recount [20 eligible starters across at least two opted-in repositories](https://github.com/serg1210/swarm/issues/154) after consumption before public expansion. These results decide whether to expand the pilot. They cannot establish causal lift.

**Isolate the bets.** Compare A against the current brief with the same underlying acceptance tests and launcher. Compare B against the current paired start with the same briefs. Keep an independent safety floor in both arms. Never expose users to a known unsafe control. Use offline replay for unsafe paths.

- **Growth.** After the pilot, randomize consenting new outside volunteers before preview within runner, setup state and task size. One assignment per person and distinct available tasks. Count the share with a first PR passing the project’s required verification on the submitted head within 24 hours of assignment. Keep declines after assignment, drop-offs and failures in the denominator. Measure confirmed starts within 120 seconds of the consent click per unique clicker. Track first-pass review, time to verified PR and repeat requests separately.
- **Decision.** Run one comparison at a time when supply and reviewer capacity allow. Plan 400 assignments per arm over at most six weeks, a proposed scale-stage sample for a ten-point effect near a 50% baseline. Freeze the sample before enrollment. Report counts and a 95% interval for the rate difference. Require the target gain and a lower bound above zero. Insufficient volume or uncertainty means inconclusive. Use the [local pilot log](PILOT.md) with opt-in anonymous slots, timestamps, variant and failure category. Share aggregates and delete study rows at close.
- **Efficiency.** Before broad rollout, run 20 matched pairs per feature on held-out fixtures, ten per runner, with an approved budget. Freeze model, base, time, review and tests within pairs. For A mix internal, behavior and interaction tasks. For B include ten clean starts, two each with expired previews, return from setup, competing claims, two tabs and lost replies. Equalize the recovery opportunity and report clean and failure results separately. Never extrapolate an artificial mix to live traffic. Confirm gains on real deployments after 14 days.
- **Quality.** Require at least as many independently accepted behaviors per million tokens, no higher regression or revert rate and no increase in median human review minutes. Reject any result obtained by weakening checks. One unauthorized, duplicate or wrong-task dispatch stops B immediately. Restore manual preview. If A increases waste or blocks good tasks, revert to author warnings. Keep either feature in pilot if its own evidence falls short.

### Count production work without rewarding padding

`retained production LOC per million = 1,000,000 × sum(eligible additions) / sum(all measured input + output tokens)`

Count each substantive new or replacement production line once in the final integrated diff, independently reviewed, passing protected tests and still present at day 14. Exclude moved or duplicate code, formatting, comments, generated/vendor output, snapshots, fixtures, tests, documentation and reverted lines. Sample diffs blind to variant for padding. Track deletions, test changes and accepted behaviors separately. A smaller correct fix can win on outcomes even when it earns zero LOC. Use identical rules on isolated trial integrations and label those results provisional.

Include drafting, probes, implementation, tool context, failed and abandoned attempts, retries, model QA and reviews across the entire assigned cohort. Count cached input once per use, respecting provider totals. Track human QA time separately. Unknown usage on any required run blocks a gain claim. Report coverage. Zero accepted work with positive cost scores zero. A zero denominator is undefined. Use totals across runs, never averages of individual ratios.

**90:10.** Report raw model output tokens to input tokens against the requested 90:10 stretch target. Avoid incentives to pad responses or starve QA. For the operating target, keep avoidable spend at or below 10% of measured tokens. Tag duplicate, stale, abandoned, rejected and corrective repeat calls once as waste. Include required first-pass review and QA in useful work on accepted changes. Report ambiguous allocation separately and withhold a pass if it could breach 10%.

For example, 120 eligible lines surviving out of 150 additions on 800,000 total tokens yields **150 retained LOC per million**. If 96,000 tokens were avoidable, waste is 12% and misses the target. This example is illustrative.

## Roadmap and release evidence

Append [v1.5](../.swarm/projects/core/project.json) after v1.4. Keep the existing milestone scope intact. The six tasks below start in draft. Before making any one claimable, pin its failing behavior test beside it, demonstrate a passing reference fix, bind the test in `verify` and check predecessor delivery. Recheck paths after the page redesign.

| Order | Task | Accountable owner | Exit evidence |
| --- | --- | --- | --- |
| 1 | [Pilot accounting](../.swarm/projects/core/tasks/first-run-scorecard.md) | Pilot lead | Failed attempts, unknown usage and retained lines reconcile on a fixture. |
| 2A | [Author checks by role](../.swarm/projects/core/tasks/task-role-brief.md) | Task authoring lead | All three profiles survive hand and automated drafting. |
| 2B | [Bind one local start](../.swarm/projects/core/tasks/approved-task-start.md) | CLI lead | Two authorizations produce one preflight and one dispatch. |
| 3A | [Check publication](../.swarm/projects/core/tasks/task-role-gate.md) | Protocol maintainer | Base-aware validation catches missing checks and preserves legacy work. |
| 3B | [Confirm agent activity](../.swarm/projects/core/tasks/task-run-evidence.md) | Runner lead | Both adapters distinguish a model response from setup. |
| 4 | [Open the prompt and follow the PR](../.swarm/projects/core/tasks/open-task-prompt.md) | Web lead | Keyboard and pointer users complete or recover from the exact run. |

Serialize changes to the shared CLI across 2B, 3A and 3B. The maintainer owns the protected plugin release, delivery record and pilot evidence. Before starting implementation, record an agreed evaluator, URL, opening and target times under [release rules](RELEASES.md). Verify these three scenarios on one identifiable build.

1. Draft an interaction with a missing Design check, correct it, and confirm the installed plugin and CLI agree. Re-run an unchanged internal task.
2. From a clean Claude Code setup, return to the original task, consent once, see the task prompt and verify the resulting PR and independently reviewed merge.
3. In Codex, invalidate a preview, reapprove the refreshed task in two tabs and lose a response. Recover the single real attempt and verify one signed credit.

**Outside scope.** Automatic team staffing, additional providers, a new analytics service, public launch announcements, a replacement site, changes to merge authority and automated submission in consumer chat windows.

## Research behind the choices

- [GitHub’s cloud agent guidance](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results) supports scoped tasks with concrete acceptance criteria. [Anthropic’s multi-agent study](https://www.anthropic.com/research/multi-agent-research-system) reports substantial orchestration cost in research workflows. Test one writer first. Its cost figures are not Swarm benchmarks.
- [Claude Code programmatic mode](https://code.claude.com/docs/en/headless) and [OpenAI non-interactive execution](https://learn.chatgpt.com/docs/non-interactive-mode) support a programmatic handoff. [OpenAI’s desktop links](https://learn.chatgpt.com/docs/app/commands) prefill a composer and leave sending to the user.
- [Agent evaluation guidance](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) favors checking the environment’s final state. The [SPACE framework](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/) supports evaluating productivity across multiple dimensions. Follow [Swarm §§10–11](PROTOCOL.md#10-measure-efficiency) by reporting delivery, costs, human effort and regressions alongside LOC.
