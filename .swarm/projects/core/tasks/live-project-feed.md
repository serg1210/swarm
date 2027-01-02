---
title: "Show who is working, what changed and how to join on the public site"
outcome: "Explore, project details and Activity agree on active work and recent outcomes"
feature: "Live activity · Phase 1"
size: "L"
status: "ready"
paths: ["site/swarm-projects.mjs", "site/swarm-bridge.mjs", "site/projects/ui.css", "site/index.html", "test/live-project-feed.test.mjs"]
after: ["live-session-rows", "live-pr-window", "live-claim-state"]
verify: ["node --test .swarm/projects/core/tasks/live-project-feed.test.mjs"]
---
## Goal

[Live activity PRD](../../../../docs/LIVE-ACTIVITY-PRD.md) · Phase 1

Combine the Phase 1 outputs in the production application. Use sessionCount and count, and the actual progress row in projectList. Pass recentActivity the scoped project and event list with a shared clock. Expose recent, source time and PR freshness. Use the real project view and the existing activity strip from #562. Pass the same session totals to networkFacts. Never use demo counts in production. Read the pinned mounted-view fixture before implementing.

Show session and contributor counts together on Explore and project detail. Include the current task, agent, phase, step when valid, signal age and safe evidence link in activity. Keep the title visible across changes. Update age without restarting animations or disturbing focus. Do not nest interactive controls. Show a dated 24-hour summary of observed openings and merges and a latest merge link when known. Label partial history as observed. Keep launch terms, setup and permissions unchanged.

## Acceptance

- Show Activity unavailable for stale activity and a last-sync time when known. Never present unavailable data as zero. With fresh zero sessions, show recent history and an eligible action. With unconfirmed availability, withhold a start.
- Use accessible text for counts and step, escape input, respect reduced motion, and verify 320px, 390px and desktop layouts. Preserve demo separation and the detailed board.
- Run the existing browser fixtures under tools/browser on a built site during maintainer review. Check that five same-account sessions, a phase change, an outage, a stop and a quiet project match the PRD. No new server or simulated workers.
- Add offline regression coverage in `test/live-project-feed.test.mjs`. Pass the pinned check, the core suite and `node --test test/site-modules.test.mjs`. Leave import-map hashes to the deploy. No live API calls or new dependencies.
