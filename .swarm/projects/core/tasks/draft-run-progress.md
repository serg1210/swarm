---
title: Show progress while a run drafts a task or tests the project
outcome: Someone watching a run that writes a new task sees each step instead of "Checking quota" for minutes
feature: Run progress
size: M
paths: ["src/briefing.mjs","test/draft-run-progress.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/draft-run-progress.test.mjs"]
---
## Goal

`jobProgress` in src/briefing.mjs reads a run's log and says which step of the briefing's checklist the run is on. When no task is open, a run drafts one from an issue, or tests the project and files what it proves (src/issue-tasks.mjs). `buildBriefing` shows a six-step checklist for each of these, but `jobProgress` does not know their log lines. It keeps answering step 2 "Checking quota" while the agent works and even after the pull request is open. If the run reviewed or rechecked a submission first, it stays on "Reviewing ..." or "Checking earlier work".

Recognise these lines (each starts with `› ` or `✓ `) and return the matching step, with `done: false` unless stated:

| Log line | Step | `now` contains |
| --- | --- | --- |
| `No open task: drafting one from issue #12: <title>` | 4 | `#12` |
| `Checking that the new check fails on the code as it is` | 5 | `check` |
| `Task drafted from #12 → <url>. A maintainer merges it ...` | 6, `done: true` | `pull request` |
| `No open task and no issue to draft from: testing the project ...` | 3 | `project` |
| `Checking that the proof fails on the code as it is` | 4 | `proof` |
| `Defect proved and filed → <url>` | 5 | `filed` |

After a defect was filed, drafting its task and checking that draft stay on step 5. When the task's pull request is open, set `pullRequest` to its address without the full stop that follows it in the log. The words in an issue title must not change the step. These lines take over from an earlier review or recheck, and a later `Claiming` or `Reviewing` line takes over from them. Keep every `now` to seven words or fewer. Progress of ordinary runs and `buildBriefing` stay unchanged.

## Acceptance

- Pass the pinned draft-run-progress check and the existing test suite offline.
- Add regression coverage in test/draft-run-progress.test.mjs without changing verification rules.
