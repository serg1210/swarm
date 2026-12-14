# Swarm integration checks

Run these from the repository root on Node 24.22.1 or a newer 24.x release. The volunteer CLI still requires no npm install in the checkout. Each tool has its own lockfile. The [integration workflow](../.github/workflows/integrations.yml) installs them separately on read-only runners. The [trusted verifier](../.github/workflows/swarm-verify.yml) and [review rules](REVIEW.md) still apply.

## Project dashboard

Pages builds the browser libraries locally from the reviewed web lockfile. To reproduce the build and Chromium checks, run

```sh
npm ci --prefix tools/web --ignore-scripts
npm run --prefix tools/web build
npm ci --prefix tools/browser --ignore-scripts
tools/browser/node_modules/.bin/playwright install --with-deps chromium
npm test --prefix tools/browser
node scripts/eval-board.mjs
node scripts/eval-pairing.mjs
```

The build writes local bundles and licenses under site/vendor. Contribute opens the selected task directly. Fuse.js searches loaded projects and task text. Floating UI positions task previews. Both load on demand. If the bundles are unavailable, literal search and manual positioning still work.

The browser suite uses real Chromium at desktop and phone widths. Intercepted requests isolate it from real GitHub activity, paid runs and local agents. It checks task identity, stale links, double-clicks, waiting for confirmation, vendor features and fallback. The loopback script separately exercises both runner choices with an inert callback. A successful test does not prove a real user's sign-in, local network permissions or pilot completion.

## Receipts and connectors

```sh
for tool in receipts inspector; do
  npm ci --prefix "tools/$tool" --ignore-scripts
  npm test --prefix "tools/$tool"
  npm run --prefix "tools/$tool" smoke
done
```

Ajv checks every ledger file against the receipt schema, including timestamps. Signature and Git verification remain in Swarm. MCP Inspector checks both the CLI and the checked-in plugin launcher with an empty home, tool discovery and a read-only project choice. The stdio test compares tool schemas across launchers, reads the advertised board, and checks rejection of an invalid project. No agent work starts.

## Dependency checks and release notes

- The [OSV workflow](../.github/workflows/osv.yml) compares new findings on a PR with the base. [Coverage and the Docker fixture](../tools/osv/README.md) describe the limits.
- The npm semver range parser is bundled under src/vendor with its license. Follow [the regeneration script](../tools/semver/build.mjs) when updating. CI rebuilds the verified tarball and compares bytes. Public Swarm PRs also check changed npm declarations against registry data. See [dependency checks](PRACTICES.md).
- [Release Drafter](../.github/workflows/release-drafter.yml) previews configuration changes with a read-only token. Pushes to main maintain an unpublished draft. The CLI, plugin manifest and packaged CLI must agree on the draft version. Receipt paths, labels, conventional titles and changed files group the PRs. The draft credits GitHub authors and links to signed Swarm receipts. A person decides when to publish and when to cut a plugin snapshot.
