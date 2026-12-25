---
title: Make the edges of form fields visible
outcome: People with low vision can see where to type, search and sort on the project page
feature: Accessibility
size: S
paths: ["site/index.html","test/form-field-outline.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/form-field-outline.test.mjs"]
---
## Goal

On site/index.html the text fields are almost invisible: "Add a project", "Volunteer goal", "Search projects and tasks", the "Sort by" list on narrow screens and the two fields in "Suggest a task" have a `#dce1d6` border, which is 1.33:1 on white and 1.27:1 on the page background. WCAG 1.4.11 asks for 3:1. Add one colour token for field borders to the first `:root` block and use it for these fields (`.add input`, `#project-search`, `.mobile-sort select`, `.field input, .field textarea`) and for `.welcome textarea`, so that the border has at least 3:1 contrast against both white and `--color-bg`. Write the colour as an opaque hex value. Keep `--color-border` and `--rule` as they are, so panels, tables and quiet buttons keep their light outline, and keep the size and background of the fields.

## Acceptance

- Pass the pinned form-field-outline check and the existing test suite offline.
- Add regression coverage in test/form-field-outline.test.mjs without changing verification rules.
