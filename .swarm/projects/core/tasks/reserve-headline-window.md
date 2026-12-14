---
title: Show the quota that actually hit the reserve
outcome: When the 5-hour window stops a run, the headline shows that window’s usage, as the checklist does
feature: First contribution
size: S
paths: ["src/briefing.mjs","test/reserve-headline-window.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/reserve-headline-window.test.mjs"]
---
## Goal

In `quotaView` in `src/briefing.mjs`, when the reserve stops a run, the headline always uses the weekly window. With the weekly window at 40% used, the 5-hour window at 85% used and `decision.go` false, `buildBriefing` returns the headline "Reserve reached: 40% used. Nothing spent." while the checklist line correctly says "Quota: 85% used, reserve reached". The volunteer sees two different numbers, and the headline names the window that still has room. The checklist line already picks the window that reached the reserve. Make the "Reserve reached" headline use that same window. Leave everything else unchanged: the headline when a run goes ahead, the paced headline, the weekly-only case and the checklist lines.

## Acceptance

- Pass the pinned reserve-headline-window check and the existing test suite offline.
- Add regression coverage in test/reserve-headline-window.test.mjs without changing verification rules.
