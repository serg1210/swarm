# Dependency comparison

[Swarm's workflow](../../.github/workflows/osv.yml) asks [OSV-Scanner v2.7.1](https://github.com/google/osv-scanner-action/blob/32d3cd482bdadfb38b186c0ad1b031902d55d932/.github/workflows/osv-scanner-reusable-pr.yml) to compare the target branch with the PR merge commit. It fails on new findings. Check the Actions annotations and download the old and new JSON artifacts to see what was scanned. The pinned workflow also checks for failed scans with missing results. The action uses a version-tagged container image.

The base can contain no supported package sources. An empty scan says nothing about unrecorded dependencies. Commit supported lockfiles for nested tools to cover their transitive packages. Manifests alone, code bundled into JavaScript, downloaded binaries and external projects can leave gaps. A passing comparison does not clear existing findings or replace Swarm's trusted verifier.

Run `node tools/osv/smoke.mjs` on a Docker host with network access to exercise the scanner and reporter on temporary data. The fixture contains only package metadata. The check requires an empty result, an actual lodash finding, a failing comparison against the empty base and a passing comparison against itself. Docker failures and unavailable data fail the check. Inspect the PR job separately for GitHub permissions and checkout behavior.
