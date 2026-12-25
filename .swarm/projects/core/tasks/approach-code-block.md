---
title: Keep an agent's whole approach when it contains a code block
outcome: A pull request shows the approach the agent wrote, and its code block never swallows the text below it
feature: Contribution report
size: S
paths: ["src/report.mjs","test/approach-code-block.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/approach-code-block.test.mjs"]
---
## Goal

`approachOf` in src/report.mjs takes the text under "## Approach" from the agent's summary, up to the next heading. It treats every line that starts with `# ` as a heading, including a shell or Python comment inside a fenced code block. For an approach that says "Reused the parser.", then a `sh` block with the lines `# run the tests` and `node --test`, then "Tested on Node 22.", it returns only "Reused the parser." and the opening fence. The rest is lost from the signed receipt, and in the pull request the fence that is never closed turns the text after it, such as how many approvals the merge needs, into code. Cutting a long approach at 1,500 characters can leave a fence open in the same way.

Ignore heading-like lines while inside a fenced code block (three or more backticks or tildes, closed by a fence of the same character that is at least as long). Never return text with a fence still open: close it, and keep the result at 1,500 characters or fewer including the closing fence. An approach without a code block, headings outside a block, the `~` for home directories and `null` for no approach must stay as they are.

## Acceptance

- Pass the pinned approach-code-block check and the existing test suite offline.
- Add regression coverage in test/approach-code-block.test.mjs without changing verification rules.
