---
title: Resume the selected task after setup without switching work
outcome: Finish setup on a computer and return to the same task, or see why it became unavailable
feature: One-click contribution
status: ready
size: S
paths: ["site/join-resume.mjs", "test/join-resume.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/join-resume.test.mjs"]
---
## Goal

Implement the following interface in `site/join-resume.mjs` for the one-click contribution flow. Keep it dependency-free and usable offline. The integration task connects it to production. See [release plan](../../../../docs/PUBLIC-LAUNCH.md) for the full flow.

## Acceptance

- Export resumeSelection(saved, rows) for saved {repo, ref, runner} and current approved board rows {repo, ref, state}. Return exactly {repo,ref,runner} only for one matching open task and runner claude or codex. Compare repository case-insensitively and return the canonical row spelling.
- Return null for stale, unknown, claimed or ambiguous selections. Never restore permissions, identity, free text, a start token or a schedule. A deliberate click is still required after returning.
- Add regression coverage in `test/join-resume.test.mjs`, including a failure case. Keep existing checks passing. Use only fixtures and injected I/O in tests.
