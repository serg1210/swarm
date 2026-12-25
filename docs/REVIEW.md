# Reviewing a change to Swarm

Open the pull request and look for **swarm-review** in Checks. Its details link
shows the current commit and how many approvals are missing. **verify** runs
the automated tests separately. Both must pass before merging to `main`.

| Change | Evidence needed |
| --- | --- |
| Owner's routine change | One explicit owner approval or one independent reviewer |
| Contributor's routine change | One independent reviewer |
| Owner's sensitive change | Owner approval plus one independent reviewer or, where `review.ownerAgentReview` is true, a recorded agent review; or two independent reviewers |
| Contributor's sensitive change | Two independent reviewers |

A reviewer is the repository owner or a collaborator with write access. The
owner exception applies only to the owner's GitHub account and only where
`review.ownerMayApprove` is true. Each account counts once. A second worker key
under the same account does not count as a second reviewer.

## Recording the decision

- **Owner** — Open the details of the pending check and copy the command into
  a new PR comment. Use one line, `Swarm approve <full-head-sha>`, replacing
  the placeholder with the full 40-character commit ID. To withdraw approval
  or request a correction, post `Swarm reject <full-head-sha>`.
- **Agent review (owner's own changes only)** — Where the project sets
  `review.ownerAgentReview` (core does), an agent's independent review of the
  owner's own change can stand in for the second account. Run the review on the
  exact head, publish its findings on the PR, then post `Swarm agent approve
  <full-head-sha>` or `Swarm agent reject <full-head-sha>` from the owner's
  account as its own comment. It counts only next to the owner's approval, adds
  at most one approval, and never counts for anyone else's change. The check
  then reads **Owner-approved + agent review**. An agent rejection stays in
  force on that commit: delete the reject comment or push a new commit to clear it. The agent runs under the
  owner's account, so this trades the second person for speed: use it while the
  project has no second maintainer, and turn it off when it gets one.
- **Independent reviewer** — Use GitHub's **Review changes** and choose
  **Approve** or **Request changes**. Review the latest commit.
- **Swarm submission** — A signed `swarm review` or `swarm maintain` comment
  also counts for an eligible account. Its signature must cover the matching
  task, submitting worker and work commit. Only the signed receipt may follow
  that commit. Keep the `[swarm]` title prefix. The CLI still uses signed reviews
  for its own merge decision. If approvals were recorded through GitHub's UI,
  merge through GitHub once both checks pass.

The check distinguishes **Owner-approved**, **Owner-approved + agent review**, **Independently reviewed** and
**Owner-approved + independent review**. A change request blocks merging.
Resolve it in the same channel where it was made. Only unedited comments
count. Post a new comment to change a decision. A push requires fresh
approval for the new head. A signed review stays tied to its work commit.

## Sensitive paths

The [core manifest](../.swarm/projects/core/project.json) defines the review
tiers. They include the verification and merge code, the sandbox, worker
identity, runners, repository access, CI, project policy and release scripts.
Both sides of renames and the packaged copy of the CLI are checked. Changes to
the policy use the rules already on `main`.

Each changed file is judged by the projects whose `paths` cover it, and a receipt
by the project it is filed under. A file that no project covers, such as a
workflow or the root `package.json`, is judged by the project named `core`. In
a repository with no `core` project it is judged by every project: the highest
quorum applies, and the owner exceptions apply only where every project allows
them. A change that touches several projects is judged the same way. A project
that names no `paths`, or whose `paths` are not a list of globs, covers the
whole repository and judges every file, next to the projects above.

## Maintaining the GitHub rule

Protect `main` with a pull request requirement and the two required checks
`verify` and `swarm-review`. Set the built-in minimum review count to zero
because GitHub cannot express the owner exception with a fixed count. Do not
add an administrator bypass. No workflow with status-write access executes PR
code. The review notification workflow has no permissions, and its only job
is to trigger a fresh read from GitHub.

After a reviewer permission change or a missed event, run **swarm-review-policy**
on `main` from the Actions tab to refresh open PRs. Editing or deleting a review
comment also triggers a refresh. An error reading evidence blocks approval.

The permission-free **swarm-review-event** workflow notifies the policy on PR changes and native review events. The policy is `src/review-status.mjs`. This repository's workflow runs that file directly, so the job that writes statuses loads only code that needs two approvals; never change it to start the whole CLI. Another repository runs the same policy as `swarm review-status` from a pinned Swarm commit. It runs from a checkout of the default branch, takes the review rules from the manifests in that checkout, reads current evidence from GitHub and writes the result to the current head. Leave GitHub's default restriction on `pull_request_target` in place. If an event from a fork needs a maintainer to allow a workflow first, a new push keeps the required check pending, and a review on an unchanged head leaves its earlier result in place until the run is allowed.

A fork's notification names no PR, so the policy refreshes only the open PR whose head matches the notifying run. A run with no match changes nothing.

Known limit: the ruleset requires a `swarm-review` status from GitHub Actions. It cannot tell which workflow posted it. Anyone with write access can push a branch workflow that posts this status. Grant write access only to people trusted to merge.
