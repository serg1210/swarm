import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/worker.mjs';

const project = { id: 'compiler', protect: ['tests/**'], verify: [{ name: 'acceptance', run: 'cargo test' }] };
const task = { id: 'parser', ref: 'compiler/parser', title: 'Parser', body: 'Implement parsing.', paths: ['src/parser.rs'], verify: [] };

for (const mode of ['shell', 'connector', 'cli']) {
  test(`${mode}: protected tests and explicit scope take precedence over generic advice`, () => {
    const p = buildPrompt({ project, task, mode, sandbox: 'none', attemptsLeft: 3, workDir: '/fixture', session: 's-fixture' });
    assert.match(p, /only files matching: src\/parser\.rs/);
    assert.match(p, /Never change: .*tests\/\*\*/);
    assert.match(p, /path restrictions take priority over the task body/);
    assert.match(p, /only when the specific test files match the allowed paths and are not protected/);
    assert.match(p, /If that is not permitted, leave tests unchanged, rely on the listed checks, and report any missing coverage/);
    assert.match(p, /cannot be completed or verified within scope, stop/);
    assert.match(p, /Attempts remaining, including this one: 3/);
    assert.match(p, /none \(UNSANDBOXED; no OS isolation or network restriction is enforced by Swarm\)/);
    assert.doesNotMatch(p, /one more attempt|sandbox with no network access/);
  });

  test(`${mode}: a test-editable task may change only allowed non-protected tests`, () => {
    const p = buildPrompt({ project: { ...project, protect: ['tests/acceptance/**'] }, task: { ...task, paths: ['src/parser.rs', 'tests/unit/**'] }, mode, sandbox: 'bwrap', attemptsLeft: 1 });
    assert.match(p, /only files matching: src\/parser\.rs, tests\/unit\/\*\*/);
    assert.match(p, /Never change: .*tests\/acceptance\/\*\*/);
    assert.match(p, /only when the specific test files match the allowed paths and are not protected/);
    assert.match(p, /Attempts remaining, including this one: 1/);
    assert.match(p, /retry only if the host allows another attempt/);
    assert.match(p, /bwrap \(external network blocked by the verifier\)/);
  });
}

test('verification environment wording reflects explicit network and planned mode', t => {
  const before = process.env.CLAUDE_CODE_REMOTE;
  t.after(() => {
    if (before === undefined) delete process.env.CLAUDE_CODE_REMOTE;
    else process.env.CLAUDE_CODE_REMOTE = before;
  });
  for (const sandbox of ['seatbelt', 'bwrap', 'docker']) {
    const p = buildPrompt({ project: { ...project, sandbox: { network: true } }, task, sandbox });
    assert.ok(p.includes(`${sandbox} (network enabled by the project)`));
    assert.doesNotMatch(p, /external network blocked by the verifier|sandbox with no network access/);
  }
  assert.match(buildPrompt({ project, task, sandbox: 'seatbelt' }), /external network blocked; localhost allowed/);
  delete process.env.CLAUDE_CODE_REMOTE;
  const localCloud = buildPrompt({ project, task, sandbox: 'cloud-vm', mode: 'shell' });
  assert.match(localCloud, /no session VM is identified and Swarm enforces no OS isolation or network restriction/);
  assert.doesNotMatch(localCloud, /You may run the verify steps yourself|network follows its allowlist/);
  process.env.CLAUDE_CODE_REMOTE = 'true';
  const cloud = buildPrompt({ project, task, sandbox: 'cloud-vm', mode: 'shell' });
  assert.match(cloud, /cloud-vm \(checks run directly in the session VM; network follows its allowlist\)/);
  assert.match(cloud, /You may run the verify steps yourself/);
  const unknown = buildPrompt({ project, task });
  assert.match(unknown, /do not assume OS isolation or network restrictions/);
  assert.match(unknown, /host reports whether another attempt is available/);
});
