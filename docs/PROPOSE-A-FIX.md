# Propose a fix

You spotted a problem in Swarm while reviewing a change or using the board. This page turns
it into an idea a maintainer can check and publish as a task. You do not need to write code.

## Check for existing work

Search the open [issues](https://github.com/serg1210/swarm/issues) and
[pull requests](https://github.com/serg1210/swarm/pulls) first. If someone already reported
it, add your evidence there instead of starting a new thread.

## Describe one small change

Keep it to one thing a person can verify. A good proposal fixes a bug, adds a missing test or
refactors code without changing what it does. For example, two pages may format the same
date with separate code. Moving that code into one shared function is a refactor: every page
shows the same text as before, and an existing test still passes.

Copy this template and fill in each line:

```
Impact: who is affected and what goes wrong for them
Evidence: what you saw, with a link or the exact text on screen
Smallest change: the one thing that would fix it
Check: how anyone can confirm the fix worked
```

## Worked example

```
Impact: a visitor on a phone cannot read the last column of the project list
Evidence: the Quota column is cut off at 390 px wide (screenshot attached)
Smallest change: let the table scroll sideways on narrow screens
Check: at 390 px wide, every column can be reached and nothing overlaps
```

## Send it

Only maintainers publish Swarm tasks. They add the acceptance test that a volunteer's change
must pass, so your idea may be reworded or split before it appears on the board.

With a GitHub account, open a new issue and paste the filled template. Without a GitHub
account, send the filled template to the person who invited you, or to anyone with an
account, and ask them to open the issue for you.
