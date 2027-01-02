import test from 'node:test';
import assert from 'node:assert/strict';
import { createActivityStream } from '../site/activity-stream.mjs';

const origin = Date.UTC(2027, 0, 2);
const iso = delta => new Date(origin + delta).toISOString();
const sessionId = '01e57832-42a0-447a-b10d-ff712767ab84';
function transition(cursor, sequence, phase, delta = 0, extra = {}) {
  return { v: 1, cursor, sequence, sessionId, id: sessionId + ':' + sequence, attempt: 1,
    type: phase === 'submitted' ? 'end' : sequence === 1 ? 'start' : 'transition',
    repo: 'serg1210/swarm', project: 'core', claimId: 31, task: 'core/example', provider: 'Codex',
    at: iso(delta), acceptedAt: origin + delta, who: 'ada', phase, ...extra };
}
function beat(cursor, sequence, delta) {
  return { cursor, sequence, sessionId, type: 'heartbeat', at: iso(delta), acceptedAt: origin + delta, who: 'ada' };
}
const first = transition(1, 1, 'writing');
const initial = { cursor: 1, events: [first] };
function fixture(t, snapshots = [initial], options = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: origin });
  const sockets = [], requests = [], views = [];
  class Source {
    constructor(url) { this.url = url; sockets.push(this); }
    addEventListener(type, fn) { assert.equal(type, 'reset'); this.reset = fn; }
    close() { this.closed = true; }
    send(event) { this.onmessage({ lastEventId: String(event.cursor), data: JSON.stringify(event) }); }
  }
  const reader = createActivityStream({ enabled: true, baseURL: 'https://pilot.example/core/', Source,
    now: () => Date.now(), onChange: v => views.push(v), fetcher: async (url, init) => {
      requests.push({ url, init });
      const body = await snapshots.shift();
      return { ok: !!body, json: async () => body };
    }, ...options });
  t.after(reader.stop);
  return { reader, requests, views, sockets, async start() {
    await reader.start();
    sockets.at(-1)?.onopen();
    return sockets.at(-1);
  } };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('snapshot and subscribe use the same cursor, with no duplicate history or late revival', async t => {
  const { reader, start, requests, views } = fixture(t);
  const socket = await start();
  assert.equal(requests[0].url, 'https://pilot.example/core/snapshot');
  assert.equal(requests[0].init.credentials, 'omit');
  assert.equal(socket.url, 'https://pilot.example/core/events?after=1');
  assert.equal(views.at(-1).active[0].phase, 'writing');
  socket.send(first);
  socket.send(transition(2, 3, 'checking', 0, { check: 'task-1' }));
  socket.send(transition(3, 2, 'checking', 0, { check: 'unit-tests' }));
  assert.equal(reader.view().active[0].check, 'task-1');
  assert.deepEqual(reader.view().events.map(e => e.sequence), [1, 2, 3]);
  assert.equal(reader.view().cursor, 3);
  socket.send(transition(4, 4, 'submitted'));
  socket.send(beat(5, 4, 0));
  socket.send(transition(6, 5, 'writing'));
  assert.deepEqual(reader.view().active, []);
  assert.deepEqual(reader.view().events.map(e => e.sequence), [1, 2, 3, 4, 5]);
  assert.equal(reader.view().cursor, 6);
});

test('reconnect only from applied cursor, refresh on gaps and ignore abandoned connections', async t => {
  const second = transition(2, 2, 'checking');
  const recovered = { cursor: 4, events: [first, second, beat(4, 2, 0)] };
  const { start, reader, sockets, requests } = fixture(t, [initial, recovered, recovered]);
  const old = await start();
  old.send(second);
  old.onerror();
  assert.ok(old.closed);
  assert.equal(reader.view().available, false);
  old.send(transition(3, 3, 'submitted'));
  t.mock.timers.tick(1000);
  const current = sockets.at(-1);
  assert.match(current.url, /after=2$/);
  current.onopen();
  current.send(transition(4, 4, 'writing'));
  assert.equal(reader.view().cursor, 2);
  await settle();
  const fresh = sockets.at(-1);
  fresh.onopen();
  assert.match(fresh.url, /after=4$/);
  assert.equal(reader.view().gap, true);
  assert.equal(reader.view().active[0].phase, 'checking');
  assert.equal(reader.view().lastSync, origin + 1000);
  fresh.reset();
  await settle();
  assert.equal(requests.length, 3);
  assert.deepEqual(reader.view().events.map(e => e.sequence), [1, 2]);
});

test('renewals only extend their current sequence, quiet work expires without a poll', async t => {
  const { start, reader, views } = fixture(t);
  const socket = await start();
  t.mock.timers.tick(30_000);
  socket.send(beat(2, 1, 30_000));
  t.mock.timers.tick(30_000);
  socket.send(beat(3, 1, 0));
  socket.send(beat(4, 2, 60_000));
  t.mock.timers.tick(59_999);
  assert.deepEqual(reader.view().active, [first]);
  assert.equal(reader.view().events.length, 1);
  t.mock.timers.tick(1);
  assert.deepEqual(views.at(-1).active, []);
  reader.reconcile([{ ...first, at: iso(29_000) }]);
  assert.deepEqual(reader.view().active, []);
  reader.reconcile([{ ...first, at: iso(119_999) }]);
  assert.equal(reader.view().active.length, 1);
});

test('verified GitHub terminal wins across fallback, rollback and an older poll', async t => {
  const { reader, start } = fixture(t);
  const socket = await start();
  const direct = { who: 'ada', sessionId: 'other', phase: 'coding', at: iso(-180_000) };
  reader.reconcile([first, direct, { ...direct, repo: 'elsewhere/x', sessionId: 'bad' }]);
  assert.deepEqual(reader.view().active, [first, direct]);
  reader.reconcile([{ ...first, phase: 'merged' }, direct]);
  reader.reconcile([first, direct]);
  assert.deepEqual(reader.view().active, [direct]);
  socket.onerror();
  assert.equal(reader.view().available, true);
  reader.stop();
  assert.deepEqual(reader.view().active, [direct]);
  reader.reconcile(null);
  assert.equal(reader.view().available, false);
});

test('bad snapshots are atomic and never advance the cursor, even after an outage', async t => {
  const bad = { cursor: 3, events: [first, transition(2, 2, 'writing'), { ...first, cursor: 3, project: 'other' }] };
  const { reader, start, sockets } = fixture(t, [initial, bad, null, initial]);
  const socket = await start();
  socket.onmessage({ data: JSON.stringify(transition(2, 2, 'checking')), lastEventId: '3' });
  await settle();
  assert.equal(reader.view().cursor, 1);
  assert.equal(reader.view().available, false);
  t.mock.timers.tick(1000);
  await settle();
  t.mock.timers.tick(2000);
  await settle();
  assert.equal(sockets.length, 2);
  assert.equal(reader.view().events.length, 1);
});

test('default off, unsafe endpoint and disabling while loading never start a stream', async t => {
  const disabled = createActivityStream({ fetcher() { assert.fail('network'); } });
  await disabled.start();
  assert.equal(disabled.view().available, false);
  await assert.rejects(createActivityStream({ enabled: true, baseURL: 'http://pilot.example' }).start());
  let done;
  const { reader, sockets, requests } = fixture(t, [new Promise(resolve => { done = resolve; })]);
  const opening = reader.start();
  reader.stop();
  assert.ok(requests[0].init.signal.aborted);
  done(initial);
  await opening;
  assert.equal(sockets.length, 0);
  assert.equal(reader.view().cursor, 0);
});

test('a long-lived reader forgets expired history without rewinding its resume cursor', async t => {
  const { start, reader, views } = fixture(t);
  const socket = await start();
  t.mock.timers.tick(86_400_000);
  assert.deepEqual(views.at(-1).events, []);
  assert.equal(reader.view().cursor, 1);
  // If the session was merely hidden, this would renew a day-old event.
  socket.send(beat(2, 1, 86_400_000));
  assert.deepEqual(reader.view().active, []);
  assert.equal(reader.view().cursor, 2);
});

test('a matching fresh GitHub row continues through an outage on its own cadence', async t => {
  const { start, reader } = fixture(t);
  const socket = await start();
  reader.reconcile([first]);
  socket.onerror();
  assert.deepEqual(reader.view().active, [first]);
  t.mock.timers.tick(90_000);
  assert.deepEqual(reader.view().active, []);
});

test('interleaved sessions preserve project slots and backfill only their own history', async t => {
  const secondId = '0f23b109-3379-4742-8948-a8415155ef97';
  const direct = transition(2, 1, 'coding', 0, { id: secondId + ':1', sessionId: secondId, claimId: undefined });
  const { reader, start } = fixture(t);
  const socket = await start();
  socket.send(direct);
  socket.send(transition(3, 3, 'verified'));
  socket.send(transition(4, 2, 'checking'));
  const view = reader.view();
  assert.deepEqual(view.events.map(e => e.cursor), [1, 2, 4, 3]);
  assert.equal(view.cursor, 4);
  assert.deepEqual(view.active.map(e => e.phase), ['verified', 'coding']);
  reader.reconcile([{ ...first, phase: 'released' }]);
  assert.deepEqual(reader.view().active.map(e => e.sessionId), [secondId]);
});
