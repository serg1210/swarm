---
title: Let maintainers add outcomes and features with swarm new-task
outcome: Show volunteers why a task matters before they pick it
feature: First contribution
size: S
paths: ["src/task-template.mjs", "src/cli.mjs", "test/task-outcome-fields.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/task-outcome-fields.test.mjs"]
---
## Goal

The board and briefing use outcome and feature, but the CLI generator omits both.
Make it easy to include them while writing a new task.

## Acceptance

- Accept optional outcome and feature strings in taskTemplate and expose them
  through --outcome and --feature in swarm new-task. List both flags in help.
- Trim and JSON-quote the values for frontmatter. Reject blank, multiline and
  non-string inputs. Use the lint limits of 120 characters for outcome and 60 for
  feature. Leave absent keys out. Preserve the other fields and the template body.
- Add regression coverage in `test/task-outcome-fields.test.mjs`. Keep existing tests passing.
