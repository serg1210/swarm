import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-host-'));
process.env.SWARM_HOME = home;
process.env.SWARM_ACTIVITY_JOURNAL = '1';
delete process.env.SWARM_LANE;
delete process.env.SWARM_PRESENCE_ACTIVE;
const { presence, reviewPresence, trackPresence } = await import('../src/presence.mjs');
const { sessionProgress, pauseSessionProgress } = await import('../src/session.mjs');
const { handle } = await import('../src/mcp.mjs');
const dir = path.join(home, 'activity');
const files = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')) : [];
const phases = file => JSON.parse(fs.readFileSync(path.join(dir, file))).events.map(row => row.event.phase);
const origin = () => 'https://github.com/serg1210/swarm.git';
const target = { repo: { github: 'serg1210/swarm' }, sub: { taskRef: 'core/check' }, runner: { name: 'claude' }, opts: {} };
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('ping, dry reviews and nested hosts cannot create activity', async () => {
  const api = () => assert.fail('unexpected GitHub call');
  const before = files();
  await handle({ jsonrpc: '2.0', id: 1, method: 'ping' });
  assert.equal(reviewPresence({ ...target, opts: { dryRun: true } }, api), undefined);
  assert.equal(reviewPresence({ ...target, sub: { taskRef: 'another/check' } }, api), undefined);
  process.env.SWARM_PRESENCE_ACTIVE = '1';
  try {
    assert.equal(reviewPresence(target, api), undefined);
    await assert.rejects(presence({ _: ['start'] }, { api, origin }), /parent/);
  } finally { delete process.env.SWARM_PRESENCE_ACTIVE; }
  assert.deepEqual(files(), before);
});

test('an interactive host checks in before launch and stops once on crash', async () => {
  const before = files(), calls = [];
  const api = async method => { calls.push(method); return { id: 31 }; };
  const launch = (name, args, options) => {
    assert.deepEqual(calls, ['POST']);
    assert.equal(options.env.SWARM_PRESENCE_ACTIVE, '1');
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('error', Error('failed to start')));
    return child;
  };
  await assert.rejects(presence({ _: ['run'], agent: 'codex' }, { api, launch, origin }), /failed to start/);
  assert.deepEqual(calls, ['POST', 'PATCH']);
  assert.deepEqual(phases(files().find(f => !before.includes(f))), ['coding', 'cancelled']);
});

test('direct activity expires on handoff and never posts again', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10_000 });
  const before = files(), calls = [];
  let idle = 0;
  const watcher = trackPresence({ project: 'core', agent: 'claude', phase: 'testing', onIdle: () => idle++ },
    async (_, __, body) => { calls.push(body); return { id: 2 }; });
  await watcher.ready;
  for (let i = 0; i < 6; i++) t.mock.timers.tick(300000);
  await watcher.stop();
  assert.equal(idle, 1);
  assert.equal(calls.length, 4);
  assert.match(calls.at(-1), /^Swarm stopped/);
  assert.deepEqual(phases(files().find(f => !before.includes(f))), ['testing', 'handoff']);
});

test('connector timers observe a bounded editing window and restart without exposing a control ID', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10_000 });
  t.after(pauseSessionProgress);
  const sent = [], board = { repo: 'org/repo', progress: (_, p) => sent.push(p.phase) };
  const session = { id: 'private-control', activityId: randomUUID(), mode: 'connector',
    expiresAt: new Date(500000).toISOString(), agent: { runner: 'connector:codex' },
    claim: { issue: { number: 5 }, commentId: 6 } };
  const start = fresh => sessionProgress(session, board, { id: 'core', verify: [] }, { ref: 'core/build', verify: [] }, fresh);
  const first = start(true);
  assert.equal(start(), first);
  first('writing', { attempt: 1 });
  for (let i = 0; i < 6; i++) {
    await handle({ jsonrpc: '2.0', id: i, method: 'ping' });
    t.mock.timers.tick(60000);
  }
  assert.deepEqual(sent, Array(5).fill('writing'));
  pauseSessionProgress();
  const next = start();
  next('writing', { attempt: 1 });
  next('checking');
  t.mock.timers.tick(60000);
  next.heartbeat();
  next('released');
  t.mock.timers.tick(60000);
  assert.deepEqual(sent.slice(5), ['writing', 'checking', 'checking', 'released']);
  const file = session.activityId + '.json';
  assert.deepEqual(phases(file), ['writing', 'waiting', 'writing', 'checking', 'released']);
  assert.ok(!fs.readFileSync(path.join(dir, file), 'utf8').includes(session.id));
});

test('manual commands share one journal and review shutdown is idempotent', async () => {
  const before = files();
  const comment = { id: 71, user: { id: 22 }, issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120' };
  const api = async (_, endpoint, body) => {
    if (endpoint === 'user') return comment.user;
    if (body) comment.body = body;
    return comment;
  };
  await presence({ _: ['start'], agent: 'codex' }, { origin, api });
  await presence({ _: ['pulse'], session: 71, phase: 'testing' }, { origin, api });
  await presence({ _: ['stop'], session: 71 }, { origin, api });
  const review = reviewPresence(target, api);
  await Promise.all([review.stop(), review.stop()]);
  const updates = files().filter(f => !before.includes(f)).map(phases);
  assert.deepEqual(updates.sort(), [['coding', 'testing', 'stopped'], ['reviewing', 'stopped']]);
});

test('claim expiry bounds automatic pulses and a shell host stays manual', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10_000 });
  t.after(pauseSessionProgress);
  for (const mode of ['connector', 'shell']) {
    const sent = [];
    const session = { id: mode, activityId: randomUUID(), mode,
      expiresAt: new Date(Date.now() + 120000).toISOString(),
      agent: { runner: mode + ':claude' }, claim: { issue: { number: 8 }, commentId: 12 } };
    const board = { repo: 'org/repo', progress: (_, p) => sent.push(p.phase) };
    const report = sessionProgress(session, board, { id: 'core', verify: [] }, { ref: 'core/build', verify: [] }, true);
    report('writing');
    for (let i = 0; i < 4; i++) t.mock.timers.tick(60000);
    assert.equal(sent.length, mode === 'connector' ? 2 : 1);
    assert.deepEqual(phases(session.activityId + '.json'), mode === 'connector' ? ['writing', 'waiting'] : ['writing']);
  }
});

test('interactive handoff directs the user outside the nested launcher', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10000 });
  const messages = [];
  t.mock.method(process.stderr, 'write', text => { messages.push(text); return true; });
  const child = new EventEmitter();
  const run = presence({ _: ['run'], agent: 'codex' }, {
    origin, api: async () => ({ id: 12 }),
    launch(_, __, options) {
      assert.equal(options.env.SWARM_PRESENCE_ACTIVE, '1');
      queueMicrotask(() => {
        t.mock.timers.tick(15 * 60_000);
        child.emit('exit', 0);
      });
      return child;
    },
  });
  await run;
  assert.match(messages.join(''), /separate terminal/i);
});
