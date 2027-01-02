import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openActivityJournal } from '../src/activity-journal.mjs';
import { progressReporter } from '../src/worker.mjs';

const checks = ['unit-tests', 'task-1'];
function fixture(t, overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-journal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = Date.UTC(2027, 0, 2);
  const open = options => openActivityJournal({ dir, now: () => now, authorized: true,
    repo: 'team/tools', project: 'core', task: 'core/fix', claimId: 8,
    role: 'QA Engineer', provider: 'codex', checks, ...overrides, ...options });
  return { dir, open, tick: ms => { now += ms; } };
}

test('local transitions precede GitHub, including throttled retries, fast checks and failure before release', t => {
  const { open, tick } = fixture(t);
  const journal = open();
  const published = [];
  const report = progressReporter({ progress(_, update) {
    published.push([update.phase, journal.stats().sequence]);
    return Promise.reject(Error('offline'));
  } }, { issue: 42 }, { runner: 'codex', checks, journal });
  report('claimed');
  report('writing', { attempt: 1 });
  report('writing', { attempt: 2 });
  report('checking', { check: 'unit-tests' });
  report('checking', { check: 'task-1' });
  report('failed', { check: 'task-1' });
  tick(1000);
  report('released');
  const rows = journal.replay();
  assert.deepEqual(rows.map(r => r.event.sequence), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(rows.map(r => r.event.phase), ['claimed', 'writing', 'writing', 'checking', 'checking', 'failed', 'released']);
  assert.deepEqual(rows.slice(3, 5).map(r => r.event.check), checks);
  assert.equal(rows.at(-1).event.attempt, 2);
  assert.equal(rows.at(-1).event.type, 'end');
  assert.ok(rows.every(r => r.status === 'queued'));
  assert.deepEqual(published, [['claimed', 1], ['writing', 2], ['checking', 4], ['checking', 5], ['failed', 6], ['released', 7]]);
});

test('restart and retry retain the original identity, with a bounded delay and explicit outcomes', async t => {
  const { open, tick } = fixture(t, { maxAttempts: 2 });
  const journal = open();
  const first = journal.record('writing');
  journal.record('verified');
  journal.record('submitted');
  await journal.flush(); // No transport configured. Leave the queue intact.
  assert.deepEqual(journal.replay().map(r => r.attempts), [0, 0, 0]);
  await journal.flush(() => { throw Error('timeout'); });
  const next = open({ sessionId: journal.sessionId });
  assert.deepEqual(next.replay().map(r => r.attempts), [1, 0, 0]);
  const seen = [];
  const send = event => { seen.push(event.id); return [null, 'accepted', 'rejected'][event.sequence]; };
  await next.flush(send);
  assert.equal(seen.length, 0);
  tick(1000);
  await Promise.all([next.flush(send), next.flush(send)]);
  assert.equal(seen[0], first.id);
  assert.deepEqual(seen, next.replay().map(r => r.event.id));
  assert.deepEqual(next.replay().map(r => r.status), ['accepted', 'rejected', 'queued']);
  tick(1000);
  await next.flush(send);
  assert.equal(next.stats().dropped, 1);
  assert.equal(next.replay(2)[0].status, 'dropped');
  assert.equal(next.stats().queued, 0);
});

test('pulses cannot create work, consume sequence, extend retention or revive a terminal session', t => {
  const { open, tick } = fixture(t, { capacity: 2, ttlMs: 5000 });
  const session = open();
  assert.equal(session.heartbeat(), undefined);
  session.record('coding');
  tick(4000);
  assert.equal(session.heartbeat().sequence, 1);
  assert.equal(session.record('coding').type, 'heartbeat');
  tick(1000);
  assert.equal(session.stats().expired, 1);
  session.record('testing');
  tick(-5000);
  session.record('reviewing');
  session.record('handoff');
  const resumed = open({ sessionId: session.sessionId });
  assert.equal(resumed.heartbeat(), undefined);
  assert.equal(resumed.record('coding'), undefined);
  assert.deepEqual(resumed.replay().map(r => r.event.sequence), [3, 4]);
  assert.equal(resumed.stats().dropped, 1);
  assert.equal(resumed.stats().ended, true);
});

test('an in-flight acknowledgement cannot overwrite later work', async t => {
  const { open } = fixture(t);
  const session = open();
  session.record('testing');
  await session.flush(async () => {
    open({ sessionId: session.sessionId }).record('stopped');
    return 'accepted';
  });
  assert.deepEqual(session.replay().map(r => [r.event.phase, r.status]), [['testing', 'accepted'], ['stopped', 'queued']]);
});

test('only approved public metadata survives and failed claims leave no files', t => {
  const { open, dir } = fixture(t);
  for (const options of [{ authorized: false }, { preview: true }, { dryRun: true }, { offline: true },
    { sessionId: '../secret' }, { repo: '/local/path' }, { task: 'other/task' }]) {
    assert.equal(open(options), undefined);
  }
  const journal = open({ provider: 'arbitrary-private', login: 'private', role: 'private-role' });
  progressReporter({ progress() {} }, null, { journal })('claimed');
  assert.deepEqual(fs.readdirSync(dir), []);
  const event = journal.record('checking', { check: 'private-check', status: 'private-status', path: 'private-file' });
  assert.equal(event.provider, 'Agent');
  assert.equal(event.claimId, 8);
  assert.equal(event.role, undefined);
  assert.equal(event.check, undefined);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, journal.sessionId + '.json'), 'utf8'), /private/);
  const other = open({ sessionId: journal.sessionId, repo: 'other/tools' });
  assert.deepEqual(other.replay(), []);
  assert.equal(other.record('writing'), undefined);
  assert.equal(journal.replay().length, 1);
});

test('a failed journal never prevents a GitHub update or claims acceptance', t => {
  const { open, dir } = fixture(t);
  const journal = open();
  const file = path.join(dir, journal.sessionId + '.json');
  fs.writeFileSync(file, '{broken');
  const posted = [];
  progressReporter({ progress(_, update) { posted.push(update.phase); } }, { issue: 2 }, { journal })('claimed');
  assert.deepEqual(posted, ['claimed']);
  assert.ok(journal.stats().writeErrors > 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('a restarted transport never sends injected fields or a broken sequence', async t => {
  const { open, dir } = fixture(t);
  const journal = open();
  journal.record('writing');
  const file = path.join(dir, journal.sessionId + '.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const change of [{ prompt: 'private' }, { sequence: 8 }, { task: 'other/task' }]) {
    const bad = structuredClone(state);
    Object.assign(bad.events[0].event, change);
    fs.writeFileSync(file, JSON.stringify(bad));
    const resumed = open({ sessionId: journal.sessionId });
    let sent = false;
    await resumed.flush(() => { sent = true; });
    assert.equal(sent, false);
    assert.ok(resumed.stats().writeErrors > 0);
  }
});

test('a full directory preserves fresh work and an expired session cannot restart silently', t => {
  const { open, dir } = fixture(t, { maxSessions: 1 });
  const first = open(), second = open();
  first.record('stopped');
  assert.equal(second.record('coding'), undefined);
  assert.equal(second.stats().writeErrors, 1);
  assert.equal(first.stats().ended, true);
  const file = path.join(dir, first.sessionId + '.json');
  fs.utimesSync(file, new Date(0), new Date(0));
  assert.equal(second.record('coding').sequence, 1);
  assert.equal(fs.existsSync(file), false);
  const stale = open({ sessionId: first.sessionId, resume: true });
  assert.equal(stale.record('coding'), undefined);
  assert.ok(stale.stats().writeErrors > 0);
});
