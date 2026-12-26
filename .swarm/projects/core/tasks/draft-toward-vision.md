---
title: Tell the drafting agent what the project is trying to become
outcome: With an empty queue, the next task is drafted with the project's vision in view
feature: Vision to work
size: S
after: ["draft-prompt-fence"]
paths: ["src/issue-tasks.mjs","test/draft-toward-vision.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/draft-toward-vision.test.mjs"]
---
## Goal

When a project has no open task, an agent drafts one from an issue (`draftPrompt` in src/issue-tasks.mjs) or looks for a defect to fix (`probePrompt`). Both prompts name the project and nothing else: the `description` and `vision` a maintainer wrote in project.json are left out, although the agent that later does the task and its reviewer both get them. So the agent that decides what the next task is does not know what the project is for. Include the project's description and vision in both prompts when they are set; `projectContext` in src/project.mjs already formats them. In the drafting prompt, ask for an outcome that moves the project toward that vision, and place this context before the issue text, outside the part marked as data. In the testing prompt, ask for the defect that most gets in the way of the vision. Each prompt holds the vision's text once, in that context: the request refers to "the vision" and does not repeat its text. With no description and no vision, add nothing about a vision. Keep every existing instruction, the fence around the issue and the list of closed findings unchanged. Keep the first line of each prompt first.

## Acceptance

- Pass the pinned draft-toward-vision check and the existing test suite offline.
- Add regression coverage in test/draft-toward-vision.test.mjs without changing verification rules.
