---
title: Redesign the project page as summary cards with layers you open
outcome: Visitors see each project's next version at a glance and open details only when they want them
size: L
paths: ["site/**"]
verify: ["node --test .swarm/projects/core/tasks/site-layers.test.mjs"]
---
## Goal

The site (`site/index.html`) shows a projects table, then stacks everything about the selected
project in one long column: facts, the version block, "Who builds what", the join box, tabs and
the task list. Visitors scroll through a wall of rows before they find what they came for.

Turn it into layers. The first layer is one summary card per project, built like the current
version block: "25% ready" in large type, the version title and when it is likely done (with the
85% line when it differs), "At 100%" and what the version gives, the segmented bar, and the legend
("1 of 4 tasks merged", "2 in review"). Clicking a card opens that project's details directly
under it, as a stack of closed sections, each with a one-line summary. Opening one section does
not open the others. Only one project is open at a time.

The page stays light: dark backgrounds are hard to read, so drop the dark color scheme.

## Acceptance

- New module `site/cards.mjs`, plain JavaScript with no imports (like `site/story.mjs`), so the page
  and Node's tests load the same file. It exports:
  - `projectCard(project, { expanded = false } = {})`, returning the HTML of one card. The card is a
    single `<button>` (or an element with `role="button"`) carrying `data-id` set to the project id
    and `aria-expanded` set to `"true"` or `"false"`.
    - With a current version: the text `<percent>% ready`, the version title, its forecast text
      (for example `likely in about 6 days`), its benefit, `<done> of <total> tasks merged`, and
      `<n> in review` when there is anything in review.
    - With every version complete: the word `Shipped` and the last version's title.
    - With no versions: `No version planned yet` and the project's share of merged tasks as a percent.
    - Every value taken from the project (names, titles, benefits) is HTML-escaped.
  - `projectLayers(project, { open = null, showAll = false } = {})`, returning the HTML of the
    project's details as `<details>` elements, one per layer, each with a `data-layer` attribute
    and a `<summary>` whose text (tags stripped) is one line of at most 80 characters. The layers
    are at least `versions`, `tasks`, `people` and `join`, and may include `story`. Only the layer
    named in `open` has the `open` attribute; with no `open`, none does.
  - The `tasks` layer lists at most 8 tasks plus a "Show all" button, unless `showAll` is true.
- `site/index.html` imports `./cards.mjs` and renders the project list with `projectCard` and the
  open project with `projectLayers`. The old projects table (`<tbody id="rows">`) and the separate
  stacked detail section (`<section ... id="detail">`) are gone.
- The page has no `prefers-color-scheme: dark` block, and `--paper`, `--panel` and `--cmd-bg` are
  light colors with dark text.
- The live updates, the Hall of fame, the Activity feed, the install tabs and the "Work on …"
  button keep working. Keyboard: cards and layer summaries are reachable with Tab and open with
  Enter or Space.
- On a narrow screen (360 px) a card fits without horizontal scrolling.
