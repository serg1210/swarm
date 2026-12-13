# Reviewing a change to Swarm

Open the pull request and look for **swarm-review** in Checks. Its details link
shows the current commit and how many approvals are missing. **verify** runs
the automated tests separately. Both must pass before merging to `main`.

| Change | Evidence needed |
| --- | --- |
| Owner's routine change | One explicit owner approval or one independent reviewer |
| Contributor's routine change | One independent reviewer |
| Owner's sensitive change | Owner approval plus one independent reviewer, or two independent reviewers |
| Contributor's sensitive change | Two independent reviewers |

A reviewer is the repository owner or a collaborator with write access. The
owner exception applies only to the owner's GitHub account and only where
`review.ownerMayApprove` is true. Each account counts once. A second worker key
under the same account does not count as a second reviewer.

## One-time exception for PR #166

Only [PR #166 at cac06fb](https://github.com/serg1210/swarm/pull/166/commits/cac06fb02b0508e380f57a2fa0e76fd120263f08)
qualifies for a single explicit owner decision instead of the usual two approvals.
It must be open, ready for review, and submitted by the owner from the original
branch in this repository to `main`. The owner must approve the full commit ID.
An earlier approval does not carry over. A rejection still blocks the change.

This exception concerns `swarm-review` only. GitHub must still pass `verify`.
A new commit or another PR must follow the ordinary rules. The exception
does not apply to the PR that proposes this policy. Remove the exception and
its tests once #166 closes.

## Recording the decision

- **Owner** — Open the details of the pending check and copy the command into
  a new PR comment. Use one line, `Swarm approve <full-head-sha>`, replacing
  the placeholder with the full 40-character commit ID. To withdraw approval
  or request a correction, post `Swarm reject <full-head-sha>`.
- **Independent reviewer** — Use GitHub's **Review changes** and choose
  **Approve** or **Request changes**. Review the latest commit.
- **Swarm submission** — A signed `swarm review` or `swarm maintain` comment
  also counts for an eligible account. Its signature must cover the matching
  task, submitting worker and work commit. Only the signed receipt may follow
  that commit. Keep the `[swarm]` title prefix. The CLI still uses signed reviews
  for its own merge decision. If approvals were recorded through GitHub's UI,
  merge through GitHub once both checks pass.

The check distinguishes **Owner-approved**, **Independently reviewed** and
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
