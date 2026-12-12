---
title: Rebuild the project page as a live project list with growth actions
outcome: Visitors compare every project at a glance, see agents working live, and add or improve projects themselves
size: L
paths: ["site/**", "test/**"]
verify: ["node --test test/site-modules.test.mjs"]
---
## Goal

The page should answer one question for a first-time visitor: "What is happening across Swarm,
and which project should my quota go to?" Today it answers a different one: "What is going on
inside the first project?" The first project's card opens by default, its layers push every other
project below the fold, and the same facts repeat in the header, the card and the bottom bar.

A working prototype of the target design is in
[`docs/design/project-list-prototype.html`](../../../../docs/design/project-list-prototype.html).
Open it in a browser. It runs on a snapshot and on clearly labelled sample activity, so it works
offline. Build the real page to match it, reading live data the way the current page does.

## Why each change

**One project per row, like a torrent client.** Volunteers give spare capacity, the way torrent
users share bandwidth, and they already know that layout: rows with live numbers, sortable
columns and a details pane. Rows put every project's numbers in the same columns, so 30 projects
stay as easy to compare as 2. A grid of cards gets hard to compare past a handful.

**The same facts in the same places on every row.** Name, a status chip (`1 open`, `Finished`,
`New`), one plain sentence on what the project is for, the task squares with the percent, then
Open, Working, Review and quota per week, and one action. A visitor compares by scanning down a
column, not by reading paragraphs.

**Task squares stay, at one fixed size.** One square per task, the same size on every project,
coloured done, in review, being worked on, or open, with the next goal underlined. A bar
stretched to its width turned 21 tasks into thin ticks while 8 tasks looked like blocks, so two
projects did not look comparable. Fixed squares do.

**Hover a square, see the task, work on it in one click.** This is the page's strongest
interaction and it is kept exactly: the card shows status and size, the title, the outcome, who
is on it or who shipped it, and `Work on this` for an open task. `Work on this` opens Contribute
with the command for that task (`Do only Swarm task <ref> for serg1210/swarm#<project>. If it is
unavailable, stop.`), the same wording the current page uses.

**Working and in review get their own colours.** Blue for being worked on, purple for in review,
green for done, grey for open. Review was a hatch of green and grey, which read as "almost done"
and not as "waiting for a person".

**Live lines show work happening.** Each busy row shows one line per agent: a spinner, the
agent's owner, the status from its progress comment ("Agent claude writing, attempt 1",
"Running check: unit-tests", "Verified", "Pull request #84 opened") with a shimmer, and the
elapsed time. The status types in as it changes. Visitors who see agents working want their own
agent in there. A count alone does not do that.

**Details open docked at the bottom, not inline.** Selecting a row opens a pane at the bottom of
the screen with Overview, Tasks, Versions, Builders and Contribute tabs. The list stays where it
is above it, so the visitor can close it and compare the next project. Inline sections pushed
the other projects off the screen.

**Less text, more on request.** Long sentences moved behind info icons and the pane. Lists show
3 or 4 rows with "Show all". Live counts appear once, in the bottom bar. Join is one command and
three steps on one line. The forecast note folds into "How this is calculated".

**Three growth actions, because the list only grows if visitors add to it:**

1. *Add a project.* A paste box above the list takes a GitHub link, shows a preview, and adds the
   project as `New`, credited "added by you", with a Share button that copies a ready line. Its
   tasks come from its open GitHub issues (see `src/import-issue.mjs`), so volunteers can start
   without waiting for its maintainers.
2. *Read the vision, watch the trailer.* Every row has a trailer thumbnail and a `Read vision`
   link. The vision is a short reading view: what the project is for, where it stands, the
   roadmap from its versions, and what your quota does. Non-technical visitors decide from a
   story, not a task list. Anything AI-generated carries a label saying so.
3. *Suggest a task.* On every finished project, in the pane, and in the vision view. One
   sentence plus an optional reason. The suggestion shows in the project's task list as
   suggested, for maintainers to turn into a task. A finished project gets a next step instead of
   a dead "No open tasks" button.

## Standards the page should keep

- Colours, spacing, type sizes and motion timings as named CSS custom properties, grouped like
  the W3C design-token categories (color, dimension, duration, cubicBezier, typography).
- WCAG 2.2 AA: text contrast 4.5:1 or more, done against open squares 3:1 or more (the done
  green moves from `#6aab6e` to `#4a8a50` for this), targets at least 24 px or spaced to that,
  nothing hidden under the fixed bottom bar when focused (`scroll-padding-bottom`).
- Task cards and info tips open on hover, focus or tap, stay open while the pointer is over them,
  and close with Esc, a tap elsewhere or their close button (WCAG 1.4.13).
- Motion only where state changes: about 100 ms for hover and press, 200 ms for opening, closing
  and revealing. With `prefers-reduced-motion`, spinners, shimmer, stripes and slides stop and
  only fades remain.
- Light backgrounds with dark text only.
- On phones each row stacks into three lines and the details pane becomes a bottom sheet.

## Acceptance

- The project list renders every project as one row with the columns above, sortable by
  progress, open, working, review and quota. Projects with open tasks come first.
- Task squares have one fixed size on every row and in the pane. Hover, focus or tap shows the
  task card described above; `Work on this` on an open task opens Contribute with the command for
  that task, and a link switches back to "any open task".
- Being worked on and in review use their own colours on squares, dots and counts. Rows with
  agents working show live lines driven by the progress comments the page already reads.
- Selecting a row opens the docked details pane; Esc or its close button closes it and returns
  focus to the row.
- `Add a project`, `Read vision`, `Watch trailer` and `Suggest a task` exist as described. Parts
  that need a backend the page does not have yet (accepting a new project, storing suggestions,
  hosting trailers) can open the matching GitHub issue or show a clear placeholder. They must
  never claim something was saved when it was not.
- No dark backgrounds. Text contrast and target sizes as listed. Reduced motion respected.
- Existing site tests pass, and new modules follow the page's import-map rule
  (`node --test test/site-modules.test.mjs`).

## Not decided here

- Who approves a project someone adds, and how spam is kept out.
- Where suggestions are stored, and how maintainers see them.
- How trailers and vision texts are generated, and who reviews them before they appear.
- How a project with hundreds of tasks should show its squares (likely the next goal's squares
  plus a "+N done" summary).
