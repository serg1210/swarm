# Release verification

The current CLI tracks **merged tasks** separately from **verified availability**.
A completed milestone permits draft notes. The Versions tab, CLI stats, release
notes and contributor notices use a reviewed delivery record for availability.
Publishing a tag, distributing the plugin and recruiting reviewers are separate
maintainer actions. The roadmap below also describes planned automation.

## Verify a delivery

1. Before work starts, name the beneficiary and outcome. Commit the milestone's
   `benefit`, ordered task IDs and `delivery` object in the protected project manifest.
   Supply `audience`, `evaluator`, HTTPS `url`, UTC `openedAt` and `targetAt`, and exactly
   three distinct `scenarios`. The trusted base CLI compares these fields during PR
   verification. Make cuts before committing this contract. Use a new milestone for
   a changed outcome. Preserve the original deadline even if a forecast changes.
2. Run `swarm lint` and review the assignment. With equal size and momentum, current
   tasks receive three times the backlog weight and the next version receives 1.5
   times. This is a weighted draw. The version estimated in a boost offer is the
   version that receives the boost.
3. Merge each change. Maintainers who implement a task outside Swarm can keep its
   definition in the milestone with `status: blocked` and `deliveredBy: maintainer`.
   Retain its pinned test beside it. Older clients skip blocked tasks. Maintainer
   completions never create volunteer receipts or donated usage.
4. Deploy one identifiable build. Have the independent evaluator run all three
   scenarios at the agreed destination. Record the actual results and stable evidence
   in a reviewed update under `delivery.verification`. Copy `url` and `evaluator` from
   the contract and set `build`, `verifiedAt`, HTTPS `evidence` and three `results`.
   Each result has the original `scenario`, identical `build` and boolean `passed`.
   The evaluator is a maintainer attestation. The CLI validates consistency, and
   does not visit the URL or authenticate the evaluator. Use `expiresAt` on the
   verification or `withdrawn: true` on delivery to retire the link.
5. Inspect `swarm stats --cwd . --json` and `swarm release-notes core 1.0`.
   The signed work must predate verification. Only available outcomes count in
   promises kept. The exact margin in hours equals target minus verification time.
   A contributor receives a local notice on a later run. Sharing is voluntary.

Core 1.0 is a **retrospective** example. Its opening time and target come from
the signed history and 85% forecast on revision `dc6d110`. The scenarios were
written later. This is not a prospective forecast experiment. No public verdict
is implied by a passing local test. See [FORECAST.md](FORECAST.md) for the model.

## Release roadmap

## Three layers

1. **Nightly heartbeat.** Every merge counts at once, and one digest a day says what landed,
   which version moved and who did it. No ceremony, no version number. Its count matches
   [Pace](PACE.md).
2. **Versions with a promise.** A version has fixed scope, one line on what it gives users,
   a stage for games and a promise date. The promise is frozen when the version opens and
   comes from the 85% forecast. When the swarm beats it, everyone sees it:
   "Promised Dec 19, shipped Dec 14, 5 days early." Shipping is an event: a tag, release
   notes built from task outcomes, credits and a note to everyone who built it.
3. **Quest rounds.** Math and research projects get no date promise. Each round has an
   effort budget in tokens or dollars and ends with a report of what was proven, ruled
   out or tried, so a round with no proof still ships knowledge.

## A version, step by step

```text
v0.7 Alpha · Playable start to finish, three levels
████████░░ 80%    Promised Dec 19 · likely Dec 15 (4 days early)
Built by 6 volunteers · 2 agents working now · promises kept: 6 of 7
```

1. **Shape.** The maintainer lists the version's tasks, marks each `must` or `cut`, and
   writes one line on what the version gives users. Game projects add a stage (Playable,
   Vertical slice, Alpha, Beta, 1.0) and a `demo` link. `swarm lint` refuses a version
   with more than 10 tasks. Small versions mean frequent wins.
2. **Promise.** A version opens when the version before it completes, or on its `opened`
   date in `project.json`, whichever is later. Its promise is the open time plus the 85%
   forecast as it stood at that moment. With no merge history yet, the promise comes from
   effort in tokens divided by the project's donated tokens per day, plus 50%. The promise is
   computed from the `opened` date (protected, maintainer-reviewed) and merge times in signed
   receipts, so anyone can recompute it, later merges never change it, and nothing new is
   stored. It never moves silently: a maintainer who moves it records the new date and the
   reason in `project.json`, and the move is shown.
3. **Build.** Task picking favours the current version (weight x3) and the next (x1.5), so
   agents finish one version instead of starting five. The card shows the promise beside
   the live forecast: ahead, on track or at risk. At risk, volunteers can boost (the offer
   says how much sooner) and the maintainer can move `cut` tasks to the next version.
4. **Ship.** When the last task's receipt reaches `main`, the version is tagged and release
   notes are published: benefit, stage, margin, hours from open to ship, tokens and dollars
   donated, each task's outcome and the credits. For `core`, plugin and site versions match.
5. **Tell.** Every contributor hears on their next run: "Your task Live progress shipped in
   v0.7, 3 days early." A share line turns the moment into an invite. The next version
   opens at once.

A project shows **promises kept**, for example 6 of 7. Because the promise is the 85%
forecast, this should run at 80 to 90%, the coverage target in FORECAST.md. A project that
keeps every promise is padding its dates; one that keeps too few needs a better forecast.

## Build projects and quest projects

| | Build project (a game) | Quest project (a math problem) |
| --- | --- | --- |
| Path to done | Known: a list of tasks | Unknown: approaches to try |
| Unit of delivery | A version with fixed scope | A round with a fixed budget |
| Clock | Promise date: the 85% forecast, frozen at open | Budget divided by the swarm's tokens per day |
| Achievement each cycle | Something to play or use, plus release notes | A round report: proven, ruled out, tried |
| Small wins inside a cycle | Each merged task moves the bar | Each verified lemma or eliminated case is a "find" |
| Verifier | Tests and review | Lean: trusted statement, no `sorry`, no new axioms |

A game's first release is scoped by stage and content, never by a calendar week:
Playable (one level, core loop), Vertical slice, Alpha (start to finish, all systems), Beta
(all content, fixes only), 1.0 (contributors in the game's credits). Each stage can hold
several small versions so a win lands every few days.

Effort is estimated from the ledger. Median tokens per task, input plus output, from the
receipts on Dec 12, 2026: S about 113k, M about 512k, L about 1.4M. A version's effort is
the sum over its open tasks; its time is that effort divided by the project's donated
tokens per day.

A quest runs in rounds. The maintainer opens a round with a budget, for example $300 of
attempts, the size Epoch's FrontierMath Erdős benchmark gives one AI per problem. Each task
is one capped attempt; an attempt that proves a lemma or rules out a case is a find,
credited to its finder. When the budget is spent, Swarm publishes the round report. The odds
are stated plainly: a DeepMind agent solved 9 of 353 open Erdős problems, about 2.5%, at a
few hundred dollars each.

## Why this design

Ten options were scored 1 to 5 on six needs: achievement (25%), fair timing (20%), bursty
quota (20%), open-ended work (10%), automation (15%) and fit with this code (10%).

| Rank | Option | Score | Verdict |
| --- | --- | --- | --- |
| 1 | Promise versions | 4.50 | Core of the system |
| 2 | Continuous delivery with a nightly heartbeat | 3.90 | Base layer |
| 3 | Effort-budget quest rounds | 3.75 | For math and research |
| 4 | Shape Up: fixed time, flexible scope | 3.35 | Borrow small versions and cuttable tasks |
| 5 | Feature milestones "when ready" (before this) | 3.25 | Extended, not replaced |
| 6 | Game stage gates | 3.20 | Names for game versions |
| 7 | Fixed calendar train | 3.15 | Rejected: quiet weeks ship empty trains |
| 8 | A version number every day | 3.15 | Rejected: numbers lose meaning |
| 9 | Seasons with reward tiers | 2.95 | Later, with many projects |
| 10 | Cash bounties per task | 2.45 | Rejected: crowds out volunteers |

The research behind it:

- People speed up as a goal gets close, and slump once it is reached
  ([Kivetz, Urminsky and Zheng](https://business.columbia.edu/insights/chazen-global-insights/goal-gradient-hypothesis-resurrected-purchase-acceleration)).
  Show the next version, never the backlog, and open the next one at once.
- Head-start progress helps only when it is real
  ([Nunes and Drèze](https://www.econbiz.de/Record/the-endowed-progress-effect-how-artificial-advancement-increases-effort/10012776821)).
- Keeping a promise satisfies, and waiting less than a stated estimate raises satisfaction
  ([Journal of Services Marketing](https://www.emerald.com/insight/content/doi/10.1108/JSM-08-2016-0301/full/html),
  [Kristiania](https://kristiania.brage.unit.no/kristiania-xmlui/bitstream/11250/3063715/4/the%20clock%20is%20ticking.pdf)).
- Fix the time and flex the scope
  ([Shape Up](https://resources.rework.com/libraries/project-management/shape-up-method));
  forecast from measured throughput
  ([Scrum.org](https://www.scrum.org/resources/blog/stop-guessing-start-forecasting-why-scrum-teams-should-embrace-monte-carlo)).
- Volunteer projects moved to time-based releases for coordination
  ([Michlmayr and Fitzgerald](https://lero.ie/wp-content/uploads/2025/11/Lero-TR-2011-04.pdf));
  Rust's train keeps the next release near
  ([Rust book](https://doc.rust-lang.org/book/appendix-07-nightly-rust.html)). Swarm keeps the
  nightly feel and skips calendar dates, because leftover quota arrives in bursts.
- Games keep players with visible updates and clear stages
  ([Steamworks](https://partner.steamgames.com/doc/store/updates)).
- A second contribution comes within about 30 days or not at all
  ([arXiv 2607.02453](https://arxiv.org/pdf/2607.02453)), so tell people quickly that their work shipped.
- Streaks help, with slack ([Duolingo](https://blog.duolingo.com/improving-the-streak));
  performance-contingent pay tends to undermine volunteers
  ([arXiv 2610.29199](https://arxiv.org/pdf/2610.29199)).
- Open-ended work is budgeted in compute
  ([Epoch](https://epoch.ai/benchmarks/frontiermath-erdos), [arXiv 2605.22763](https://arxiv.org/pdf/2605.22763),
  [BOINC credit](https://en.wikipedia.org/wiki/BOINC_Credit_System)).

## What not to do

- Pad promises to look early. The promise is the 85% forecast, nothing more.
- Let a budget shorten a promise. A boost changes the forecast through real merges only.
- Ship on a calendar, or pressure volunteers with countdowns or guilt-based streaks.
- Pay cash per task.
- Promise a date on a quest. Promise a budget and a report, and state the odds.
