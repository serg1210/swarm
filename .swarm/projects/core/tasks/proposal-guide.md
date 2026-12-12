---
title: Help a volunteer turn a review finding into a task
outcome: A volunteer can suggest a testable fix without writing code
feature: First contribution
size: S
paths: ["docs/PROPOSE-A-FIX.md"]
verify: ["node --test .swarm/projects/core/tasks/proposal-guide.test.mjs"]
---
## Goal

Write a short guide that someone with no developer tools can use after they spot a problem in Swarm.

## Acceptance

- Use 100–350 words. Link to the Swarm issues and pull requests pages so readers can check for existing work.
- Include a worked example and a copyable template in a fenced block. Name the user impact, evidence, smallest change and check in that template.
- Give an example of a refactor that preserves behavior. Explain that only maintainers publish Swarm tasks and how to propose an idea without a GitHub account.
- No setup commands, login secrets or unverified promises.
