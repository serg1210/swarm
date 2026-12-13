# Can two people ship one useful feature together?

**Pilot proposal · no run recorded.** A visitor opens Swarm, chooses one version and
copies a checklist they can paste into a team conversation. They can see what the
version promises, what merged and what remains. The builders can return to the same
[public site](https://serg1210.github.io/swarm/) and try what they helped ship.

This is a small test of the [vision](https://github.com/serg1210/swarm/wiki)
and [delivery standard](https://github.com/serg1210/swarm/wiki/Delivery-standard).
The checklist gives volunteers a way to show a teammate the exact scope before either
of them contributes. Run it with the tools already in the repository. The six automation
tasks below can wait.

## P0 · Ship the checklist

The proposed clock is **72 hours from the merge of this task pack**. Record that merge
URL and UTC instant as the baseline. Publish the exact deadline, scope and return link
in the pilot log before the first claim. A later estimate can change. The original
deadline stays in the record. No one has committed volunteer time by opening this plan.

| Order | Core task | Owner of the next step | Evidence |
| --- | --- | --- | --- |
| 1 | [checklist-text](../.swarm/projects/core/tasks/checklist-text.md) · S | First contributor builds the formatter | Merged PR, signed task receipt, passing examples |
| 2 | [checklist-copy](../.swarm/projects/core/tasks/checklist-copy.md) · S | Second contributor connects it to Versions | Merged PR, signed receipt, passing keyboard and clipboard checks |
| 3 | Verify and deliver | A person who built neither task checks the deployed revision | Deployment run, exact build SHA, live URL, results below |
| 4 | Close the loop | Owner posts the result in the pilot log, then contributors return voluntarily | Credits with task links and a recorded return or unknown |

Only step 1 is initially ready. After merge and task sync, preview it with
`node bin/swarm.mjs first --repo serg1210/swarm --task core/checklist-text`.
A preview makes no claim. Use the first task log for the pilot record. After step 1
passes on main, the owner promotes step 2 by changing its task status to ready and
removing the blocker paragraph in a reviewed change. Preview the second task by its
own ref. Record each manual intervention, wait and retry so we know what to automate.

### What passes on the live site

Use the same deployed revision for all checks. Save the Pages run link, timestamp,
browser, version chosen and actual pasted text or screenshot. Recheck after any code change.

| Check | Action | Required result |
| --- | --- | --- |
| Scope | Open Swarm core → Versions, expand the list and copy two different rows | Each paste has only that version's title, benefit and tasks in order |
| Accuracy | Compare the pasted boxes with the board for a version with mixed states | All merged tasks and only merged tasks are checked. Waiting and unknown work stays visible |
| Fallback | Deny clipboard permission and use the button from the keyboard | Selectable text matches the normal paste and the UI explains how to copy it |
| Phone | Repeat at 375px width without signing in | The action is reachable, the text is usable and no agent starts |

No account system, posting integrations, new scheduler or redesign belongs in this release.
A missing required behavior blocks acceptance. Record harmless visual defects for later.
Allow at most two owner-authorized repairs per failed check within the original time and
volunteer budget. Stop earlier if either runs out. No automatic extra spend.

### Record the outcome even if the pilot stalls

| Question | Record in the pilot log |
| --- | --- |
| What did we promise? | Original scope link, opening UTC, original due UTC, first estimate or unknown, any revisions and reasons |
| Who built it? | Task → PR → signed receipt → voluntary public credit. Count distinct people separately from worker keys |
| Did the product work? | Four results with evidence, independent reviewer, deployment URL and SHA, known defects |
| Was it on time? | Use the later of acceptance and working live check. Record elapsed hours and difference from the original deadline |
| Did someone come back? | Link the result and credit from each task log. Record observed opens or voluntary confirmations within 48 hours, plus any second contribution within seven days. Silence is unknown |
| What required help? | Human handoffs, time waiting for review and deployment, repair attempts, and cost or agent minutes when available |

Report the results separately. **Product delivered** requires all four checks on a working
build. **Collaboration demonstrated** requires two distinct people contributing through
Swarm, at least one outside the owner account, with independent verification.
**Feedback observed** requires a contributor confirming they opened the credited result.
A single-author run can pass the product checks while leaving collaboration unproven.
A manual handoff is evidence about coordination. It cannot establish autonomous operation.

At the deadline record on time, late or still undelivered. A late fix preserves the miss.
Count all originally due releases, including unfinished and withdrawn ones. With one
pilot report the actual times and counts. A single outcome cannot establish forecast accuracy.

<details>
<summary>Copy this into the first task log before anyone claims work</summary>

```markdown
### Checklist pilot

We are adding Copy checklist to Swarm core → Versions.
Try the result at https://serg1210.github.io/swarm/ when the live checks pass.

- [ ] Record the scope permalink, merge UTC and original due UTC (+72 hours)
- [ ] Record the initial estimate or unknown, then append any revisions with reasons
- [ ] Link formatter PR, receipt and credit
- [ ] Link board PR, receipt and credit
- [ ] Record deployment run, exact revision and independent reviewer
- [ ] Verify two different versions paste separately
- [ ] Verify only merged work is checked
- [ ] Verify denied clipboard access offers a usable fallback
- [ ] Verify the action at 375px without sign-in
- [ ] Append live evidence, acceptance UTC, first working check UTC and known defects
- [ ] Record deadline result, manual interventions, waits, retries and cost if known
- [ ] Link the result back to both task logs and credit the people who helped
- [ ] Record voluntary confirmations within 48 hours and repeat contributions within seven days

Product delivery, collaboration and contributor return are each unproven until evidence is linked.
```

</details>

## P1 · Automate what the pilot exposed

Record even a failed or inconclusive pilot, then promote only tasks whose prerequisites
are satisfied. The owner uses the same reviewed status change as in step 2. The table
gives the promotion order. Swarm does not yet interpret these dependencies automatically.

| Promote after | Core task | Decision it enables |
| --- | --- | --- |
| Pilot verdict | [delivery-contract](../.swarm/projects/core/tasks/delivery-contract.md) · M | Can the owner define one testable outcome, scope, exclusions and a fixed date? |
| Contract | [delivery-proof](../.swarm/projects/core/tasks/delivery-proof.md) · M | Can the same build pass independent checks and actually open? |
| Proof | [delivery-route](../.swarm/projects/core/tasks/delivery-route.md) · M | Can the next run choose in-scope build, review, wait or stop without manual task assignment? |
| Proof | [delivery-score](../.swarm/projects/core/tasks/delivery-score.md) · M | Did the original promise hold, including when the deadline moved? |
| Proof | [delivery-credit](../.swarm/projects/core/tasks/delivery-credit.md) · M | Can a returning builder open their release without another donation? |
| Score and routing | [delivery-front](../.swarm/projects/core/tasks/delivery-front.md) · M | Can a stranger tell what is coming, when and how to help in one screen? |

When several tasks touch the CLI, integrate one at a time and rerun the previous checks.
The next trial should use a fresh two-task outcome and the same evidence table. Test
whether the agent selects the right work on its own, hands off to review and stops
at publication without the owner assigning task IDs. Compare interventions with P0.

### Keep one definition of delivered

The existing v1.0 and v1.1 milestones retain their scope. Keep the following tasks
blocked until their specifications and pinned tests agree with verified delivery.

- [promise-display](../.swarm/projects/core/tasks/promise-display.md) can format the new timing data. Use all due commitments for the new score.
- [release-notes](../.swarm/projects/core/tasks/release-notes.md) can format the public summary and credits. Use verified availability as the event.
- [ship-notice](../.swarm/projects/core/tasks/ship-notice.md) can offer the credited result on a future run. Reuse the contributor key to avoid a second notice.

Existing task weighting, effort estimates, milestone size limits and demo links remain
useful inputs. None is a prerequisite for copying the first real checklist.
