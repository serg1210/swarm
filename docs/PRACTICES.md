# What a dependency check proves

## Decision

Apply a single offline policy to the exact tree a worker proposes. The worker checks
the index after verification and gives failures to the next attempt. CI independently
checks the signed submission against the rules at its merge base. Editing a commit
message cannot select a different policy. Swarm's public PR workflow also checks changed npm
declarations against the registry before running PR code. Signed submissions
keep the task's dependency policy. Ordinary PRs have no task allow-list.
Local CI and other repositories default to offline verification. See
[Adopting Swarm](ADOPTING.md#practice-checks).

Shell and connector sessions share a finish step. Check the staged files there
before signing, let the contributor fix a failure in the same session and carry
warnings into the submitted or queued summary. A reviewer or maintainer checks
the signed work commit again, including when a recent review allows the merge
to skip rerunning the sandbox. Neither path needs a registry connection.

Keep the comparison pure. A manifest entry is identified by file, section and full
override path. Changing an alias or switching package source counts as adding code.
A list authorizes the package actually installed. Non-registry sources require an
explicit unrestricted task. Report the installed name but keep raw URLs, tokens and
registry messages out of pull requests. Reject invalid manifests and read failures.

## Boundaries

This builds on the dependency comparison in [#83](https://github.com/serg1210/swarm/pull/83).
Test each case from the two reviews, then exercise a signed submission with conflicting
commit text and a worker that needs a retry. Use simulated registry data in tests.

The npm check inspects declarations. It cannot prove which version a lockfile will
resolve or whether package code is trustworthy. Exact versions can be checked for
deprecation. For ranges, compare an identifiable major and flag unresolved versions.
Other ecosystems need human review. No new npm runtime dependency is required.
