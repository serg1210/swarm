---
title: "Respect task permissions and retry limits in worker instructions"
outcome: "Agents can follow the generated prompt without touching protected tests or assuming extra retries"
status: "blocked"
deliveredBy: "maintainer"
size: "S"
sourceIssue: "https://github.com/serg1210/swarm/issues/340"
paths: ["src/worker.mjs","test/worker-scope.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/issue-340.test.mjs"]
---

Source issue https://github.com/serg1210/swarm/issues/340

## Goal
Make buildPrompt describe the effective scope in CLI, shell and connector modes. The host enforces task and project paths independently of the prompt. Keep those controls intact. See the pinned tests for observable wording requirements.

## Acceptance
- Give allowed paths and protected exclusions precedence over generic advice. Only request test edits where permitted. Direct agents to report gaps and use existing checks when tests are protected.
- Use the actual retry budget or defer to the host for remaining attempts. Do not promise a fixed additional attempt or unconditional sandbox isolation.
- Keep mode-specific finish and abandon instructions. Cover source-only tasks with protected tests and tasks with editable tests in test/worker-scope.test.mjs.
