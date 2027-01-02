# Working in serg1210/swarm

**Start here.** This repository uses the [Swarm protocol](SWARM.md). Read it before coding.

Keep the [live board](https://serg1210.github.io/swarm/) up to date when working directly on this repository. Swarm task runners, task sessions and Swarm reviews signal automatically. Skip this step inside those jobs, for read-only questions, dry runs, offline work, forks, or if the operator has not authorized public GitHub updates.

If `SWARM_PRESENCE_ACTIVE=1`, the parent launcher is already sending a heartbeat for this session. Skip manual check-ins. When launching an interactive agent in a trusted checkout with permission to post publicly, use `node bin/swarm.mjs presence run --agent codex` or `--agent claude`. It checks in on launch, renews and stops on exit. Do not use it to launch a second agent inside a running session.

For authorized direct coding without a launcher, you MUST start with a check-in from a trusted checkout before editing.

```sh
node bin/swarm.mjs presence start --agent codex
```

Use `--agent claude` or `--agent other` as appropriate. Add `--project gtm` for GTM work. Keep the returned session number for this run. You MUST update the same session immediately on each phase change and every five minutes while working. Use the actual number in place of SESSION.

```sh
node bin/swarm.mjs presence pulse --session SESSION --phase testing
node bin/swarm.mjs presence stop --session SESSION
```

Use phase `coding`, `testing` or `reviewing`. Stop on completion, cancellation or handoff. With browser-only GitHub access, follow the single-comment format on [issue 120](https://github.com/serg1210/swarm/issues/120). Never publish prompts, files, logs, private information or credentials. Never check in for another session. A failed signal should not block work or cause an access request.

Before submitting changes, run the relevant tests. When editing a site module, run `node --test test/site-modules.test.mjs`. Leave the import-map versions in `site/index.html` alone: the deploy writes them.
