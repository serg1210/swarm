# Precedents: Swarm core

What reviewers of this project objected to, one entry per decision, taken from real reviews and
fixes. This is what the code alone does not show. Every reviewing agent gets the entries below in
its prompt, as evidence and not as rules: an entry applies when the change in front of it has the
same shape.

Adding an entry: when a review rejects a change for a reason a later reviewer could miss, or a
merged change turns out to be wrong, add the entry in a maintainer's pull request. Quote the
review or the fix; do not write an entry from memory. Put the entries that matter most first: the
prompt carries whole entries up to 12,000 characters and only points here for the rest.

### sandbox-local-ip-matches-outbound
- Source: commit 3edacb1 (2026-11-17), a leak this repository shipped until a test dialled out · fixed
- Path: `src/sandbox.mjs`
- Lesson: In a macOS `sandbox-exec` profile, `(local ip ...)` filters the local end of the socket only. A rule that allows `network*` on `(local ip "localhost:*")` also allows outbound connections to any remote address, so the network is not cut off. The rule that leaked was `(allow network* (local ip "localhost:*") (remote ip "localhost:*"))`: a `remote ip` filter beside it did not help. Loopback needs each direction spelled out: bind and inbound on the local address, outbound on `(remote ip "localhost:*")`.
- Shape: After `(deny network*)`, an `(allow network* ...)` or `(allow network-outbound ...)` rule that carries a `local ip` filter, alone or with a `remote ip` filter beside it
- Said: "a bare `(allow network* (local ip "localhost:*"))` also matches outbound connections to any address, which is how this profile used to leak"

### pr244-literal-invisible-characters
- Source: review of #244 and of #252 · rejected, redone with escapes in #265 and #296
- Path: `src/catalog-tasks.mjs`, `src/issue-draft.mjs`, their tests
- Lesson: Write zero-width, bidi and control characters as `\u` escapes or `\p{..}` classes, in source and in tests. Literal ones cannot be read in a diff, even when the behaviour is correct. `src/history.mjs` already has the escaped class.
- Shape: A regex or a test string that contains raw U+200B to U+200F, U+202A to U+202E, U+2060 to U+2069 or U+FEFF
- Said: "a change meant to stop hidden bidi text from reordering the board adds raw bidi overrides to the source. That is the "Trojan Source" pattern: a reviewer can't see the ranges, and GitHub flags such files."

### pr150-label-and-target-disagree
- Source: review of #150 · rejected, redone in #176
- Path: `site/cards.mjs`
- Lesson: An addition the task did not ask for is a reason to reject when it changes what a named action does, and when it needs a second copy of logic that lives elsewhere.
- Shape: A link or button whose label names one destination and whose target is another; a helper that repeats another function's sort or truncation rules; a test that fixes a rule the task does not state
- Said: "a link labelled "Read pull request #N" just scrolls to a row, and the person has to click again to reach the PR"

### pr365-prompt-loses-the-real-signal
- Source: review of #365 · rejected
- Path: `src/worker.mjs`, `src/session.mjs`
- Lesson: When a change edits instructions that agents follow, each instruction must still name the signal the code really gives. Replacing a concrete step with general wording loses behaviour that no test of one mode will show.
- Shape: A prompt edit that deletes a concrete instruction such as "If it reports a failure, fix the problem and call it again" and puts "consult the host" or "when authorized" in its place; tests that run only one of the modes that carry the wording
- Said: "That never says how to consult the host or what counts as authorized. An agent following the prompt as written may stop after its first failed finish and waste the retries it still has."

### pr368-name-pattern-decides-permission
- Source: review of #368 · changes requested, closed unmerged
- Path: `src/worker.mjs`
- Lesson: Whether a concrete file may be edited is decided by the matcher that enforces it (`matchesAny` over the task's paths and the protected globs), not by a naming convention for test files.
- Shape: A prompt or a check that says a file is off limits because its name looks like a test (`*.test.mjs`, `test_*.py`, `*_test.go`) while the task's `paths` allow it
- Said: "TEST_PATH examines a glob or naming convention, which cannot decide permission on a concrete file."
