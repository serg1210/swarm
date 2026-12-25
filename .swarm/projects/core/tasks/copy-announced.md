---
title: Tell screen reader users when a command is copied
outcome: A screen reader says that the command was copied, or how to copy it by hand
feature: Accessibility
size: S
paths: ["site/index.html","test/copy-announced.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/copy-announced.test.mjs"]
---
## Goal

The Copy buttons on site/index.html only swap their own label to "Copied" or "Selected" for two seconds. Many screen readers do not read a changed label on a button that already has focus, so nothing confirms the copy, and when the browser blocks the clipboard nobody hears that the text now has to be copied by hand (WCAG 4.1.3). Add one empty `<span class="sr" id="copy-status" role="status">` to the page body, just before `<aside id="dock">`. In the copy click handler (after `const copyResets`), write a message that contains "copied" to it after a successful copy, and the existing "Copy manually with Ctrl+C, ⌘C or the Copy menu." after a blocked one. Empty it when the button label resets, so the next copy is announced again. Buttons inside `.version-copy` already have their own status line: keep using that one, with its current text, and leave the shared one empty. Keep the button labels, and do not hide a command that was visible before the copy.

## Acceptance

- Pass the pinned copy-announced check and the existing test suite offline.
- Add regression coverage in test/copy-announced.test.mjs without changing verification rules.
