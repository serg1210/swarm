---
title: Show task progress in Windows high contrast mode
outcome: Visitors who use a contrast theme see the progress bars, the legend colours and the task markers
feature: Accessibility
size: S
paths: ["site/index.html","test/high-contrast-progress.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/high-contrast-progress.test.mjs"]
---
## Goal

Windows contrast themes (`forced-colors: active`) replace every background colour. The progress rail, the task bar under it, the legend swatches and the task markers in the project panel on site/index.html are drawn only with backgrounds, so all of them disappear: the legend is a row of words with no colours and the Progress column is empty except for "77 / 102 done". Playwright shows it with `page.emulateMedia({ forcedColors: "active" })`. In the page CSS, add a `@media (forced-colors: active)` rule that sets `forced-color-adjust: none` on the painted parts only: `.merged-track` and its fill, `.slice`, `.sq::before`, `.lg` and `.dot`. Text, buttons, the `.sq` button itself and the `.scrub` slider must keep following the system colours, so their labels and focus outlines stay visible. Nothing changes outside high contrast mode. Put the rule after the last `prefers-reduced-motion: reduce` block, near the end of the style sheet.

## Acceptance

- Pass the pinned high-contrast-progress check and the existing test suite offline.
- Add regression coverage in test/high-contrast-progress.test.mjs without changing verification rules.
