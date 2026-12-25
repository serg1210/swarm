import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-left-')));
const home = path.join(tmp, 'home');
process.env.SWARM_HOME = home; // read when util.mjs loads
const oldPath = process.env.PATH;
test.after(() => {
  process.env.PATH = oldPath;
  fs.rmSync(tmp, { recursive: true, force: true });
});
const { pulseSession } = await import('../../../../src/session.mjs');
const { createIdentity } = await import('../../../../src/identity.mjs');
const { resolveRepo } = await import('../../../../src/repo.mjs');
const identity = createIdentity({ handle: 'tester' });

const MIN = 60_000;
const file = path.join(home, 'sessions', 's-test.json');
/** An unfinished session with `ms` left on its claim. Half a minute of slack keeps a slow machine out of the result. */
function session(ms, extra = {}) {
  const s = { id: 's-test', status: 'active', mode: 'shell', repoSpec: 'o/r', taskRef: 'core/x', branch: 'main', attempts: 1,
    workDir: '/private/clone', prompt: 'private prompt', agent: { runner: 'shell:claude' }, claim: { ref: 'refs/swarm/claims/core/x', sha: 'x' },
    expiresAt: new Date(Date.now() + ms).toISOString(), ...extra };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(s));
  return s;
}

test('a pulse names the task and the whole minutes left, and never changes the session', async () => {
  for (const [ms, minutesLeft] of [[90 * MIN + 30_000, 90], [42 * MIN + 30_000, 42], [MIN + 30_000, 1], [30_000, 0]]) {
    const s = session(ms);
    const before = fs.readFileSync(file, 'utf8');
    const answer = await pulseSession(s.id, { identity });
    assert.deepEqual(answer, { github: false, task: 'core/x', expiresAt: s.expiresAt, minutesLeft });
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
});

test('a pulse for a task on GitHub says the same', async () => {
  // The clone Swarm keeps for o/r, and a `gh` that is always offline: progress is a courtesy.
  const dir = path.join(home, 'repos', resolveRepo('o/r').slug);
  fs.mkdirSync(path.join(dir, '.swarm/projects/core/tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.swarm/projects/core/project.json'), JSON.stringify({ name: 'Core', verify: [{ name: 't', run: 'true' }] }));
  fs.writeFileSync(path.join(dir, '.swarm/projects/core/tasks/x.md'), '---\ntitle: X\n---\nBody\n');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'seed');
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho offline >&2\nexit 1\n', { mode: 0o755 });
  process.env.PATH = bin + path.delimiter + oldPath;

  const s = session(42 * MIN + 30_000, { base: git('rev-parse', 'HEAD'), claim: { task: 'core/x', issue: { number: 5 }, commentId: 9 } });
  const answer = await pulseSession(s.id, { identity });
  assert.deepEqual(answer, { github: true, task: 'core/x', expiresAt: s.expiresAt, minutesLeft: 42 });
});

test('a pulse on an expired, ended or unknown session still fails', async () => {
  await assert.rejects(pulseSession(session(-1000).id, { identity }), /This session has expired\./);
  await assert.rejects(pulseSession(session(MIN, { status: 'submitted' }).id, { identity }), /is submitted/);
  await assert.rejects(pulseSession('s-none', { identity }), /No session/);
});
