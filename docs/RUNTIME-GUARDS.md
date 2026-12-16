# Runtime guard experiments

Based on 609e8d3c2b3d0b118b05835772b081be91ac5cec. The PR includes a generated review candidate only. No release or host installation was performed. Bump release versions and rebuild against the reviewed integration commit before shipping.

## Reproduce

```sh
node --test test/runtime-guard.test.mjs test/after-run-offers.test.mjs test/boost.test.mjs test/connector.test.mjs test/update.test.mjs
node scripts/probe-plugin-prerequisites.mjs
node bin/swarm.mjs version --json
```

In a nested local test environment, the connector suite used the repository's nested fixture mode. Three connector checks failed when testing with macOS Seatbelt inside the outer sandbox. The nested fixture result does not establish production isolation.

## Dependency selection (#339)

The probe loads each bundle's actual project loader and selector with an explicit B task depending on A. It creates a fixture receipt and removes it. The original tracked 0.6.3 copy at 609e8d3 reported open/open/open. The disposable build passed build-plugin --check and reported blocked/open/blocked. The protected Inspector check caught differing connector schemas, so this PR now includes the candidate snapshot. Both launchers passed the same schemas and the same blocked/open/blocked probe locally. Both report 0.6.3. Version alone cannot distinguish them. Run the probe with --require-tracked when cutting a reviewed release. This test covers local selection only. It does not verify the receipt signature or gate legacy clients at the authority.

## Host contract (#338)

For a version or update invocation, launch an isolated host process with SWARM_REQUEST_INTENT set to version, update or auto-update. Only swarm_version is allowed on MCP. The CLI allows version, help and the MCP server. The report is local and cannot attest a desktop installation, latest reviewed release or organization settings. No installation is attempted.

MCP callers must send intent on work requests. Use donate for explicit donations, scheduled-donation with unattended true for scheduled swarm_donate, and review or maintain for the corresponding tools. swarm_begin accepts donate or scheduled-donation. Missing and mismatched intentions fail before runner selection. Update callers with the plugin release. A tool argument is a routing declaration, not proof of the user's consent. The host must restrict available tools per request. A generic persistent connector cannot infer host intent from unrelated calls.

## Assertion retry budget (#337)

A local worker records only digests and the attempt index for unambiguous TAP assertion failures. Different assertions, timeouts, crashes and potentially truncated diagnostics do not count as equivalent. Two matching observations park the task for the same mirror, base and task. The next repository revision can retry. This budget is machine-local and supplementary to existing attempt limits. Storage failure leaves those limits in force. It does not synchronize remote workers, distinguish baseline regressions or implement site hash repair. No public diagnostics or credit are created by this mechanism.
