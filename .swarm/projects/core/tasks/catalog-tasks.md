---
title: Extract ready tasks from approved external project data
outcome: Only valid tasks belonging to the listed project reach its public queue
feature: Approved listings
status: ready
size: S
paths: ["src/catalog-tasks.mjs", "test/catalog-tasks.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/catalog-tasks.test.mjs"]
---
## Goal

Implement the following interface in `src/catalog-tasks.mjs` for the approved listings flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export publicTasks(project, tasks) for task summaries shaped like site-data. Return a new array of {ref,title,size,state} for valid open or done tasks. Require a lowercase project/task reference in the selected project and a nonempty title. Coalesce duplicates by ref with done taking priority. Normalize unknown size to M.
- Exclude drafts, blocked work and unrelated rows. Drop any commands, HTML metadata, acceptance code or extra fields. Treat titles as text. Return [] for malformed input. Never execute repository code.
- Add regression coverage in `test/catalog-tasks.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
