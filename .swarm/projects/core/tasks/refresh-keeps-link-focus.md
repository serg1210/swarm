---
title: Keep keyboard focus on a link when the board refreshes
outcome: Someone reading the board with a keyboard or screen reader keeps their place when live data arrives
feature: Accessibility
size: S
paths: ["site/index.html","test/refresh-keeps-link-focus.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/refresh-keeps-link-focus.test.mjs"]
---
## Goal

The board redraws its lists while people read them. `put(id, html)` in the inline script of site/index.html replaces the markup with `innerHTML`, which deletes the link that has keyboard focus. In the Activity list this happens about every two minutes, because each row shows its age ("3m ago"): focus drops from a pull request link to the page body, and the next Tab starts again from an unrelated place. Change `put` so that when the element it redraws contains the focused link, focus moves to the link with the same `href` attribute in the new markup, through the existing `restoreFocus` helper. If no link with that address is left, do not focus a different one. Do not move focus that is outside the redrawn element, and still skip the redraw when the markup is unchanged. Change only `put`; the focus handling at the end of `render` stays as it is.

## Acceptance

- Pass the pinned refresh-keeps-link-focus check and the existing test suite offline.
- Add regression coverage in test/refresh-keeps-link-focus.test.mjs without changing verification rules.
