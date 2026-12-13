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

The build writes ESM files, CSS and third-party licenses under site/vendor. The page loads the three features on demand without a public CDN. Driver.js guides visitors on request. Fuse.js searches loaded project and task text. Floating UI places previews. If a bundle is unavailable the tour explains how to continue, search uses literal matches, and previews use manual positioning. No search grants access to a project.

The browser suite uses real Chromium at desktop and phone widths. Intercepted requests isolate it from real GitHub activity, paid runs and local agents. It checks task identity, stale links, double-clicks, waiting for confirmation, vendor features and fallback. The loopback script separately exercises both runner choices with an inert callback. A successful test does not prove a real user's sign-in, local network permissions or pilot completion.

## Receipts and connectors

```sh
for tool in receipts inspector; do
  npm ci --prefix "tools/$tool" --ignore-scripts
  npm test --prefix "tools/$tool"
  npm run --prefix "tools/$tool" smoke
done
```

Ajv checks every ledger file against the receipt schema, including timestamps. Signature and Git verification remain in Swarm. MCP Inspector checks both the CLI and the checked-in plugin launcher with an empty home, tool discovery and a read-only project choice. No plugin release is made by these checks.

## Optional source outlines

Repomix runs only when the operator configures the CLI worker. For a trusted installation outside volunteer checkouts, run

```sh
npm ci --prefix tools/repomix --ignore-scripts
export SWARM_REPOMIX_CLI="$PWD/tools/repomix/node_modules/repomix/bin/repomix.cjs"
node tools/repomix/smoke.mjs "$SWARM_REPOMIX_CLI"
```

The worker reads at most 12 eligible JS or TS files totaling at most 128 KiB from the base revision. Both task and project paths must allow each file. A temporary directory contains only selected text. The outline is quoted as untrusted data and limited to 8 KiB. Compression is best effort. Missing tools, small tasks, timeouts or excessive output leave the normal prompt intact. Use `unset SWARM_REPOMIX_CLI` to disable. The smoke test covers the sample's exported signature and excludes its implementation and a protected file. Measure tokens per verified change on comparable real tasks before drawing conclusions about cost.

## Dependency checks and release notes

- The [OSV workflow](../.github/workflows/osv.yml) compares new findings on a PR with the base. [Coverage and the Docker fixture](../tools/osv/README.md) describe the limits.
- The npm semver range parser is bundled under src/vendor with its license. Follow [the regeneration script](../tools/semver/build.mjs) when updating. CI rebuilds the verified tarball and compares bytes.
- [Release Drafter](../.github/workflows/release-drafter.yml) previews configuration changes with a read-only token. Pushes to main maintain an unpublished draft. Future pushes can update its body. The draft credits GitHub authors and links to signed Swarm receipts. A person decides when to publish and when to cut a plugin snapshot.
