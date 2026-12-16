// The worker prompt describes the scope the host enforces: allowed paths, the protected list on
// top of them, where tests may be edited, and the retry budget each mode really has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/worker.mjs';

const project = (protect) => ({ id: 'demo', protect, verify: [{ name: 'unit-tests', run: 'node --test' }] });
const task = (paths) => ({ ref: 'demo/parser', title: 'Parser', body: 'Parse digits.', verify: [], paths });
const sourceOnly = { project: project(['tests/**']), task: task(['src/parser.mjs']) };
const withTests = { project: project([]), task: task(['src/parser.mjs', 'tests/parser.mjs']) };
const modes = [
  { mode: 'cli' },
  { mode: 'cli', agentShell: true },
  { mode: 'shell', workDir: '/project', session: 'trial' },
  { mode: 'connector', workDir: '/project', session: 'trial' },
];
const label = (m) => m.mode + (m.agentShell ? ' (agent shell)' : '');

for (const m of modes) {
  test(`${label(m)}: protected tests are not editable and gaps are reported`, () => {
    const p = buildPrompt({ ...sourceOnly, ...m });
    assert.match(p, /Never change: [^\n]*tests\/\*\*/);
    assert.match(p, /"Never change" list overrides the allowed files and any general advice/);
    assert.match(p, /Test edits are not permitted in this task/);
    assert.match(p, /Rely on the existing checks and report any missing test coverage/);
    assert.doesNotMatch(p, /Add or update tests/);
  });

  test(`${label(m)}: tests in the allowed paths may be updated, and only there`, () => {
    const p = buildPrompt({ ...withTests, ...m });
    assert.match(p, /Add or update tests when you change behaviour, but only in test files your allowed paths permit: tests\/parser\.mjs\./);
    assert.match(p, /report the gap in your summary/);
    assert.doesNotMatch(p, /Test edits are not permitted/);
  });

  test(`${label(m)}: no fixed retry and no unconditional sandbox promise`, () => {
    const p = buildPrompt({ ...sourceOnly, ...m });
    assert.doesNotMatch(p, /one more attempt/i);
    assert.doesNotMatch(p, /in a sandbox/i);
    assert.match(p, /an automated verifier runs these steps:\n {4}- unit-tests: node --test/);
  });
}

test('an allowed test path that is also protected stays protected', () => {
  const p = buildPrompt({ project: project(['tests/**']), task: task(['src/parser.mjs', 'tests/parser.mjs']) });
  assert.match(p, /Test edits are not permitted/);
});

test('cli: the retry line follows the actual budget, or defers to the host', () => {
  assert.match(buildPrompt({ ...sourceOnly, attemptsLeft: 2 }), /can try again\. Attempts left after this one: 2\./);
  assert.match(buildPrompt({ ...sourceOnly, attemptsLeft: 0 }), /This is the last attempt: if a step fails, there are no attempts left\./);
  assert.doesNotMatch(buildPrompt({ ...sourceOnly, attemptsLeft: 0 }), /try again/);
  assert.match(buildPrompt(sourceOnly), /the host decides whether you get its output and another try: it tracks the remaining attempts/);
  assert.match(buildPrompt(sourceOnly), /End with a short summary/);
});

test('shell and connector: finish again only while attempts are left, and abandon stays', () => {
  const shell = buildPrompt({ ...sourceOnly, mode: 'shell', workDir: '/project', session: 'trial' });
  assert.match(shell, /task finish returns its output and tells you how many attempts are left/);
  assert.match(shell, /task finish --session trial[^\n]*If it reports a failure with attempts left, fix the problem and run task finish again\. If it says no attempts are left, stop/);
  assert.match(shell, /task abandon --session trial/);
  const connector = buildPrompt({ ...sourceOnly, mode: 'connector', session: 'trial' });
  assert.match(connector, /swarm_finish returns its output and tells you how many attempts are left/);
  assert.match(connector, /call swarm_finish with[^\n]*If it reports a failure with attempts left, fix the problem and call swarm_finish again\. If it says no attempts are left, stop/);
  assert.match(connector, /call swarm_abandon/);
});
