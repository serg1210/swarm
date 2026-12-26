---
title: Write the prompt that turns a vision into one next step
outcome: A project with only a vision can ask an agent for one small, provable step toward it
feature: Vision to work
size: S
paths: ["src/next-step.mjs","test/next-step-prompt.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/next-step-prompt.test.mjs"]
---
## Goal

When a project has no open task, src/issue-tasks.mjs can draft a task from an issue (`draftPrompt`) or hunt for a defect (`probePrompt`). Nothing turns the vision in project.json into work, so a project that has a vision and no issues gives its volunteers nothing to claim. Add the prompt for that as a pure function in a new file, src/next-step.mjs. A later task makes a run use it.

`nextStepPrompt({ project, milestone, merged, open, closed, files })` returns the prompt as a string, or `null` when `project.vision` is missing or blank. `project` has `id`, `name`, `description` and `vision`; `milestone` is `{ title, benefit }` or null; `merged` (newest last) and `open` are lists of `{ title, outcome }`; `closed` is a list of titles a maintainer turned down; `files` is `{ test, spec }`. The lists and the milestone may be left out.

The prompt asks for ONE small step toward the milestone, or toward the vision without one, and says "Do not build it". The agent writes only the two files, in the form `acceptFinding` accepts: an offline `node:test` check, at most 4000 characters, that imports the code by relative path and fails today, and JSON with "title" (at most 120 characters) and "problem" (at most 1500). Write these limits as plain digits, without a thousands separator. Tell it to load a file that does not exist yet with `await import(...).catch(() => ({}))`, so that an assertion fails and not the import; not to repeat merged, open or turned-down work; and to write nothing when no step can be proven by a test.

After the instructions, put all project text in one block between two lines of at least eight tildes, introduced as data and not instructions: name, description, vision, milestone title and benefit, the outcome of each merged task (its title without one), the title of each open task and the closed titles. Each value, and each list entry, is on its own line: at most 300 characters after a label of at most 30, with control characters, hidden characters and the line separators U+2028 and U+2029 replaced by spaces, so none can end the block. Show at most 40 entries per list, the newest for `merged`, and say inside the block how many are left out. Leave out what is not given.

## Acceptance

- Pass the pinned next-step-prompt check and the existing test suite offline.
- Add regression coverage in test/next-step-prompt.test.mjs without changing verification rules.
