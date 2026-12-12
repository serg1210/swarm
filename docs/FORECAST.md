# When will the next version ship?

## Today

In `src/milestones.mjs`, `roadmap` feeds `throughputSamples` the receipt times from
`projectSummaries` in `src/cli.mjs`. It uses at least 24 and at most 336 hourly buckets.
`forecastHours` samples those buckets with replacement, including idle hours. Its middle
trial supplies the likely time and its 85th percentile supplies the conservative time.
A burst of six merges in the last two hours gets the same weight as six merges ten days
ago. A large unclaimed change also costs exactly as much as a small fix awaiting review.
The progress percentage already uses size, so it can tell a different story from the time.

In `site/index.html`, `model()` divides the number of unfinished tasks by a seven-day
merge rate to estimate the whole project. A burst in the last two hours barely moves
that average on a busy project. The latest 50 pull requests can omit early merges in a
busy week, and a quiet week can erase the estimate entirely. The version card uses
the forecast from `site-data` even when live status changes. A just-merged task can
therefore disappear from the count without changing the displayed estimate.

## Signals

Start with one record per completed task in a project, identified by its full task
reference. Use the earliest valid receipt in the merged ledger. Its signature covers
who recorded the work. The worker's clock can be wrong and the receipt precedes
review. Treat its timestamp as a proxy for completion. When available, use GitHub's
merged time for that same task on the live board. Ignore invalid and future events.
A public branch name alone is weak evidence. Prefer confirmed ledger entries for
historical replay and never count a receipt and its pull request twice.

Take task size from the project's task file. Join a live claim to its submission by
worker and task. GitHub timestamps give elapsed time for a claim or a pull request in
review. Where available, measure claim-to-merge durations for each size. Old claims
expire and inactive reviews can stall. Use a default elapsed time of zero if the start
is unavailable. A checkout without a live board can only report outstanding work as open.

Receipt usage and the hourly ledger in `src/ledger.mjs` show historical spend. Running
boosts can report elapsed hours and the change in measured usage locally. Treat this
as context for maintainers. Spend is easy to game, some runners report zero, and
retries can burn quota without making progress. A budget pledge alone must never
shorten an estimate. A boost moves the first model through real claims, reviews and merges.

## Model

Use one pure function in `site/forecast.mjs`, re-exported by `src/forecast.mjs`.
Give small, medium and large tasks one, two and three units respectively. Default
unknown sizes to medium. Count all unfinished work in earlier versions before the
current version. An already shipped version has zero hours remaining. With no history
in the last fourteen days, return unknown for both times and say why.

Compute a baseline rate in units per hour over the time since the first observed
merge, rounded up to a whole hour and bounded to 24–336 hours. Include idle time.
For a fast rate give each merge of age h hours a weight of 2 raised to the power
−h/3, a half-life of three hours. Divide weighted units by the integral of that
decay over the observation window, about 4.33 hours for a long window. If the sum
of the weights is N, give the fast rate a share of N / (N + 2) and the baseline the
remaining share. One fresh completion gets limited influence. Several close together
change the estimate immediately.

An open task costs its full weight. Start a working task at 75% of its weight and
a task in review at 35%. Let these discounts shrink as elapsed time increases.
Use the median positive claim-to-merge duration for that size, or six hours per unit
without samples. After one such duration halve the discount. This avoids assuming
that a week-old review is certain to finish any minute.

The likely time (50%) is remaining units divided by the blended rate. Model duration
as lognormal with this median and log-scale deviation 0.45 plus the inverse square
root of the number of observed merges. Multiply the median by exp(1.0364 times
that deviation) for the conservative time (85%). Keep fractional hours until
display. These initial parameters are hypotheses to check against history.
Analytical quantiles need no random seed and give both clients the same answer.

For example, consider six small tasks merged exactly one hour ago and two small
tasks 240 hours ago. The baseline is 8 / 240 or 0.033 units per hour. The six recent
merges carry about 4.76 units after decay. The fast rate is about 1.10 and its
share is 70%. The blend yields about 0.79 units per hour. One open medium task and
one newly reviewed small task need 2.35 units. Expect roughly 3 hours at the median
and 6.9 hours at the conservative percentile.

## Accuracy

Run `swarm forecast --backtest` on the merged ledger. Freeze one prediction per
milestone when its predecessors have all finished and at least one project completion
is observable. For the first milestone use the first observed completion. Include
all events tied at that instant. Feed the model only records visible by that cutoff.
Keep the remaining tasks open unless historical stage evidence actually exists.
Compare the predicted deadline to the last required completion. Skip milestones
already finished at the cutoff or without a usable estimate. Report incomplete
versions separately so a short history cannot be mistaken for strong evidence.

Report the number of completed versions at or before the 85% deadline, the denominator
and their ratio. With zero eligible observations show insufficient history. Target
80–90% coverage over at least 30 completed milestones. Also track median absolute
error in hours and check the 50% deadline. Compare changes on later releases held out
from tuning. Today's manifest cannot reconstruct past scope changes, and receipt
timestamps understate review delays. Label every replay with those limitations.

## Showing it

Print the same two times in `swarm stats`, the briefing and the project page.
A typical line reads “Likely in about 3 hours · 85% in about 7 hours”. Put the
reason next to it, for example “6 tasks merged in the last 2 hours.” When pace
changes, recompute on refresh and replace the reason with the new evidence. Show
“no pace yet” for a cold start, and “shipped” once the version is complete.
Keep the weighted completion percentage independent of the timing model.

## Plan

1. **core/forecast-live** adds the shared estimator in `site/forecast.mjs` and
   `src/forecast.mjs`, cumulative estimates in `src/milestones.mjs`, replay in
   `src/cli.mjs`, and the two times with their basis in `src/stats.mjs`,
   `src/briefing.mjs`, `site/index.html` and `site/cards.mjs`. Exercise fixed-time
   examples and historical cutoffs in `test/forecast.test.mjs`. Include the shared
   file in the npm package and the plugin build before distribution.
2. Record confirmed merge, claim and review times in `src/board/github.mjs` and
   export a bounded historical series from `src/cli.mjs`. Distinguish actual merge
   times from receipt proxies in replay output.
3. Compare boost hours and receipt costs with realized throughput in
   `src/ledger.mjs` and `src/stats.mjs`. Keep spend out of the model unless it
   improves held-out accuracy across runners.
4. Save dated milestone scopes and predictions for prospective evaluation. Publish
   coverage by project and size in `src/stats.mjs` once sample sizes support it.
