# Live activity task queue

[Product requirements](LIVE-ACTIVITY-PRD.md) · [How to claim work](../SWARM.md)

Start with any of the four independent Phase 1 tasks below. Each has a different set of editable files. Use one worker per task. The PRD groups this work under **Live activity** without changing the scope of an existing release. A linked task file is the specification. Its GitHub issue is the claim log.

## Phase 1 · Repair the GitHub view

Swarm publishes a claim log after the listed dependencies merge. [PR #562](https://github.com/serg1210/swarm/pull/562) restored standard Claude footer handling in the Pages feed and CLI. The first task covers the remaining raw-reader discrepancy and protects that fix.

| Task | Outcome | Waits for |
| --- | --- | --- |
| [core/live-checkin-footer](../.swarm/projects/core/tasks/live-checkin-footer.md) | Keep direct check-in parsing consistent across the board and CLI | None |
| [core/live-session-rows](../.swarm/projects/core/tasks/live-session-rows.md) | Keep each working session and its current step in the project view | None |
| [core/live-pr-window](../.swarm/projects/core/tasks/live-pr-window.md) | Summarize recent project pull requests without double counting | None |
| [core/live-launch-proof](../.swarm/projects/core/tasks/live-launch-proof.md) | Show a running agent only after matching fresh progress | None |
| [core/live-claim-state](../.swarm/projects/core/tasks/live-claim-state.md) | Separate reservations from fresh worker signals on the detailed board | live-checkin-footer, live-launch-proof |
| [core/live-project-feed](../.swarm/projects/core/tasks/live-project-feed.md) | Show who is working, what changed and how to join on the public site | live-session-rows, live-pr-window, live-claim-state |

## Phase 2 · Enforce the reporting lifecycle

Draft only. No claim logs until a maintainer approves the scope and pins the verification steps.

| Task | Outcome | Waits for |
| --- | --- | --- |
| [core/live-agent-roles](../.swarm/projects/core/tasks/live-agent-roles.md) | Carry an assigned role from task setup to activity rows | live-project-feed |
| [core/live-event-journal](../.swarm/projects/core/tasks/live-event-journal.md) | Record ordered transitions before each unit of work | live-agent-roles |
| [core/live-host-lifecycle](../.swarm/projects/core/tasks/live-host-lifecycle.md) | Make every supported host own its heartbeat and shutdown | live-agent-roles, live-event-journal |

## Phase 3 · Pilot live delivery

Draft only. No claim logs until a maintainer approves the scope and pins the verification steps.

| Task | Outcome | Waits for |
| --- | --- | --- |
| [core/live-service-ingest](../.swarm/projects/core/tasks/live-service-ingest.md) | Accept opt-in activity events and acknowledge durable receipt | live-host-lifecycle |
| [core/live-stream-recovery](../.swarm/projects/core/tasks/live-stream-recovery.md) | Reconnect the board without duplicate or resurrected agents | live-service-ingest |
| [core/live-pilot-evidence](../.swarm/projects/core/tasks/live-pilot-evidence.md) | Measure runner-to-browser delivery and newcomer participation | live-stream-recovery |

## Phase 1 release checks

- [ ] Replay the [four simultaneous Codex sessions](../test/live-replay.test.mjs) through the existing readers. Check 38 versions, 20 changes, one account and four tasks. Inspect the browser after a stale sample arrives on a newer page build. Run the [CI regression cases](../test/live-pipeline.test.mjs) before release.
- [ ] Run each pinned check on the implementation, then the existing core and site module suites. The pinned tests deliberately fail on the pre-fix tree.
- [ ] Replay the issue #120 format mix and task #534 phase sequence offline. Keep the parsing measurement separate from what a browser could see between snapshot reads.
- [ ] Check the built board and default site using tools/browser at desktop, 390 px and 320 px. Verify accessible activity, quiet and unavailable views, evidence links and explicit join consent.
- [ ] Compare with the current main branch and any pending redesign before merging UI work. Test the fresh deployed snapshot against GitHub. Record residual polling delays before starting Phase 2.

Preview the first task without claiming it or spending model quota.

```sh
node bin/swarm.mjs first --repo serg1210/swarm --task core/live-checkin-footer
```

Replace the task reference with any published row. A preview does not start work. Wait for the host to confirm the claim before editing.
