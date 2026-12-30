// A pulse tells the working agent its task and how many whole minutes its claim still lasts,
// without renewing the claim or touching the session file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-time-left-')));
const home = path.join(tmp, 'home');
process.env.SWARM_HOME = home; // read when util.mjs loads
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { pulseSession } = await import('../src/session.mjs');
const { createIdentity } = await import('../src/identity.mjs');
const identity = createIdentity({ handle: 'tester' });

const MIN = 60_000;
const file = path.join(home, 'sessions', 's-left.json');
// Half a minute of slack keeps a slow machine from crossing a minute boundary.
function session(ms, extra = {}) {
  const s = { id: 's-left', status: 'active', mode: 'shell', repoSpec: 'o/r', taskRef: 'core/y', branch: 'main', attempts: 0,
    workDir: '/private/clone', prompt: 'private prompt', claim: { ref: 'refs/swarm/claims/core/y', sha: 'y' },
    expiresAt: new Date(Date.now() + ms).toISOString(), ...extra };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(s));
  return s;
}

test('a pulse reports the task, the deadline and whole minutes left, rounded down', async () => {
  for (const [ms, minutesLeft] of [[120 * MIN + 30_000, 120], [5 * MIN + 30_000, 5], [MIN + 30_000, 1], [30_000, 0]]) {
    const s = session(ms);
    const before = fs.readFileSync(file, 'utf8');
    const answer = await pulseSession(s.id, { identity });
    assert.deepEqual(answer, { github: false, task: 'core/y', expiresAt: s.expiresAt, minutesLeft });
    assert.equal(fs.readFileSync(file, 'utf8'), before, 'a pulse never writes or renews the session');
    assert.doesNotMatch(JSON.stringify(answer), /private/);
  }
});

test('a pulse on an expired, ended or unknown session still throws', async () => {
  await assert.rejects(pulseSession(session(-1000).id, { identity }), /This session has expired\./);
  await assert.rejects(pulseSession(session(10 * MIN, { status: 'abandoned' }).id, { identity }), /is abandoned/);
  await assert.rejects(pulseSession('s-missing', { identity }), /No session/);
});
