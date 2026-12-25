# How Swarm works

[Adding a project](ADD-YOUR-PROJECT.md) · [What else Swarm does](WHAT-SWARM-DOES.md) · [Swarm Protocol](PROTOCOL.md) · [Forecast method](FORECAST.md)

Swarm is a set of rules that lets many people's AI assistants build one piece of software
together. The people never need to meet, and nobody has to take anybody's word that the
work is good.

Many people pay for an AI coding assistant and leave part of it unused each week. Swarm
points that leftover time at open projects. The rules below are what keep the result
trustworthy: every piece of work is small, has a test agreed in advance, is checked by a
machine, and is read by someone other than its author.

## Who does what

| Role | What they do |
| --- | --- |
| **The owner** | Runs the project. Decides what gets built, writes the jobs, and sets what counts as finished. |
| **The volunteer** | Lends their AI assistant. Picks the project and sets how much it may spend. |
| **The checker** | An automatic test run that belongs to the project. The worker cannot change it or skip it. |
| **The reviewer** | A second, independent party who reads the finished work and repeats the checks before it is accepted. |

## The path of one job

1. **The owner writes a job card.** One change the user will notice, the files that may be
   touched, and the test that proves it works.
2. **A volunteer's assistant reserves it.** Only one worker holds a job at a time. Everyone
   else moves on to another.
3. **The assistant does the work.** It works on a fresh private copy of the project and can
   edit only the files the card allows.
4. **The checker tests it.** On the volunteer's computer the tests run in a sealed box with
   no internet. If they fail, the assistant gets one more try.
5. **The result is signed and sent in.** A signed record says what was done, by which
   assistant, and what it cost. Nothing is sent before the tests pass.
6. **A reviewer confirms, and it joins the product.** The project re-runs every test itself,
   a reviewer reads the change, and only then is it added.

## The standard methods

Every Swarm project follows the same working rules. The numbers are the defaults. An owner
can tighten them.

| Standard | Method | What it means |
| --- | --- | --- |
| **1 change per job** | Small jobs | A job delivers one change that one reviewer can understand alone. Unrelated changes are split into separate jobs. |
| **150 lines** | A size alarm | A job that changes more than about 150 lines gets a second look to see whether it should be split. It is a prompt to check. A job that cannot be split stays whole. |
| **Test first** | "Finished" is agreed up front | Each job names its test before anyone starts. The worker cannot edit that test, the project's rules, or the checker. |
| **90 minutes** | One worker per job | A reservation lasts 90 minutes. If the worker disappears, the job frees itself for the next volunteer. |
| **2 tries** | No endless retries | If the tests fail, the assistant sees why and tries once more. A second failure hands the job back with a note on which test stopped it. |
| **$3 per try** | A spending limit | Each try stops at $3 of AI use, counted at the provider's public prices. A run does one job unless the volunteer asks for more. |
| **20% kept back** | Only leftovers are used | Swarm leaves a fifth of the volunteer's weekly allowance untouched, and can be set to run only when unused allowance is about to expire. |
| **1 reviewer** | Independent review | Someone other than the author must approve each change. An owner can ask for two on sensitive parts, as Swarm does for its own safety and approval rules. |

## Job sizes

Every job is labelled small, medium or large. The label sets how much it counts toward
progress and how much AI effort to plan for.

| Size | Counts as | Lines changed | Files touched | AI effort planned | Cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small | 1 unit | 44 | 2 | 113,000 tokens | $0.24 |
| Medium | 2 units | 143 | 6 | 512,000 tokens | $0.80 |
| Large | 3 units | 337 | 5 | 1,380,000 tokens | $1.47 |

Lines, files and cost are the middle value of finished jobs in Swarm's own project: 53
small, 11 medium, 4 large. The large row rests on few jobs. A token is a word-sized piece
of text the AI reads or writes. Cost is at the provider's public prices.

About seven in ten job cards are small: 90 small, 18 medium and 6 large out of 126.

## Tests and code

The rule is that tests travel with the change they prove, and that test lines, code lines
and documentation are counted separately so that none hides behind another. Swarm sets no
fixed quota. This is what the finished work shows.

**For every 10 lines of product code, 7 lines of tests.** Across the finished jobs: 3,103
lines of product code, 2,156 lines of tests and 1,023 lines of documentation. That is on
top of the test the owner writes for each job.

| Measure | Result |
| --- | --- |
| Changes that brought their own tests | 74% (54 of 73) |
| Changes that passed the checks on the first try | 90% (66 of 73) |
| Changes that stayed under the 150-line mark | 88% (64 of 73) |

## How many jobs to start at once

Starting more work than can be finished creates a pile of half-done changes. So the number
of new starts is the smallest of four numbers, minus what is already waiting for review.

| Volunteers free | Jobs that don't overlap | Tries the budget allows | Changes reviewers can read today |
| ---: | ---: | ---: | ---: |
| 12 | 6 | 8 | **4** |

The smallest is 4. Two changes are already waiting for review, so **2 new jobs** start
today. Other volunteers are pointed to reviewing instead.

When choosing which job goes first, Swarm repairs anything broken, then picks what moves
the next release forward, then prefers jobs that touch different parts. If nothing suitable
is ready it stops. It never invents filler work.

## Predicting the finish date

Swarm gives two dates for each release. The **likely** date is an even bet. The **safe**
date is the one it expects to meet about 85 times in 100, and that is the date promised
when a release opens.

Both come from how fast jobs have actually been finishing, with recent hours weighted more.
Unfinished work counts by size: a job nobody has started counts in full, a job in progress
counts as 75% left, and a job waiting for review counts as 35% left.

## What "done" means

Swarm uses five different words for progress, and each needs its own proof. A change being
added to the project is not the same as a user being able to use it.

1. **Checked.** The tests passed on the volunteer's machine.
2. **Submitted.** The project has received the change and its signed record.
3. **Accepted.** The project re-tested it, a reviewer approved it, and it was added.
4. **Milestone complete.** Every promised result in the release has passing proof.
5. **Available.** Someone tried the finished build where users get it, and every promised
   scenario worked.

## How the rules improve

Each project records what it took to deliver: time, cost, failed tries and human effort.
Failures are kept, because they save the next project from repeating them.

A working rule changes only after a fair side-by-side trial with the same budget, deadline
and tests. It becomes a shared recommendation only when a second project repeats the gain
on fresh work. A result that got faster by dropping a test does not count.

## Where the numbers come from

The rules are from the [Swarm Protocol](PROTOCOL.md), version 1.0 draft, the
[project guide](PROJECT-GUIDE.md) and the [forecast method](FORECAST.md). The figures are
from the signed records of the 73 jobs finished in Swarm's own project by 24 December 2026.
Other projects will differ.
