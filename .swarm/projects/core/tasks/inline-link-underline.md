---
title: Underline links inside sentences
outcome: People who cannot tell the green from the grey can find the links in the text
feature: Accessibility
size: S
paths: ["site/index.html","test/inline-link-underline.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/inline-link-underline.test.mjs"]
---
## Goal

site/index.html removes the underline from every link (`a { text-decoration: none; }`), so a link inside a sentence differs from the words around it only by colour. That green has a contrast of 1.04:1 against the muted grey text and 2.37:1 against the body text, where WCAG 1.4.1 needs 3:1 or another visible cue. Examples are "gh" under "What you need", "Customize, Plugins" in the Desktop app instructions, the pull request numbers in Activity, the footer, and the messages in the project panel. Underline links inside running text: at least those in `p`, `li`, `dd` and `small`. Leave links shaped as buttons (`.btn`), the page header and the fixed status bar without an underline. Change only the CSS next to the general `a` rules at the top of the style sheet; colours stay the same.

## Acceptance

- Pass the pinned inline-link-underline check and the existing test suite offline.
- Add regression coverage in test/inline-link-underline.test.mjs without changing verification rules.
