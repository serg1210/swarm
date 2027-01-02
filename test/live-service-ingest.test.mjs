import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openActivityJournal } from '../src/activity-journal.mjs';
import { openActivityStore } from '../src/activity-ingest.mjs';
import { activityClient } from '../src/activity-client.mjs';

function fixture(t, overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-ingest-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let time = Date.UTC(2027, 0, 2);
  const now = () => time;
  const scope = { repo: 'serg1210/swarm', project: 'core', task: 'core/example', claimId: 21, checks: ['unit-tests'] };
  const journal = openActivityJournal({ dir, now, ...scope, provider: 'Codex', role: 'QA Engineer', authorized: true });
  const grant = { ...scope, sessionId: journal.sessionId, who: 'ada', expiresAt: time + 172800000 };
  const file = path.join(dir, 'store', 'state.json');
  const config = { file, now, enabled: true, verify: async key => key === 'fixture' ? grant : null, ...overrides };
  const store = openActivityStore(config);
  const client = { enabled: true, endpoint: 'https://pilot.invalid/events', trustedOrigin: 'https://pilot.invalid', credential: 'fixture' };
  return { grant, journal, store, config, file, client, tick: n => { time += n; } };
}

test('only scoped journal records enter storage and revocation also applies to retries', async t => {
  const { grant, store, journal, config, file } = fixture(t);
  const start = journal.record('writing');
  assert.equal((await openActivityStore({ ...config, enabled: false }).accept(start, 'fixture')).status, 403);
  for (const bad of [{ v: 2 }, { repo: 'evil/repo' }, { project: 'other' }, { type: 'end' },
    { who: 'ada' }, { note: 'private' }, { role: 'operator' }, { at: 'yesterday' }, { sequence: 0 },
    { task: 'core/other' }, { claimId: 22 }, { check: 'private' }, { provider: 'unknown' }]) {
    assert.ok((await store.accept({ ...start, ...bad }, 'fixture')).status >= 400);
  }
  assert.equal((await store.accept(start, 'other')).status, 401);
  assert.equal(fs.existsSync(file), false);
  const accepted = await store.accept(start, 'fixture');
  assert.equal(accepted.event.who, 'ada');
  assert.equal(accepted.event.cursor, 1);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  grant.who = 'eve';
  assert.equal((await store.accept(start, 'fixture')).status, 403);
  grant.who = 'ada';
  grant.expiresAt = 0;
  assert.equal((await store.accept(start, 'fixture')).status, 401);
  assert.equal(store.snapshot().cursor, 1);
});

test('restart preserves acknowledgements, gaps fill history, late writes cannot reopen an end', async t => {
  const { store, journal, config, tick } = fixture(t);
  const first = journal.record('writing');
  const check = journal.record('checking', { check: 'unit-tests' });
  const pulse = journal.heartbeat();
  const end = journal.record('submitted');
  const { event } = await store.accept(first, 'fixture');
  const restored = openActivityStore(config);
  tick(5);
  assert.deepEqual(await restored.accept(first, 'fixture'), { status: 200, event });
  assert.equal((await restored.accept({ ...first, attempt: 2 }, 'fixture')).status, 409);
  assert.equal((await restored.accept(end, 'fixture')).status, 201);
  assert.equal((await restored.accept(check, 'fixture')).status, 201);
  assert.equal((await restored.accept(pulse, 'fixture')).status, 409);
  assert.equal((await restored.accept({ ...check, sequence: 4, id: check.sessionId + ':4' }, 'fixture')).status, 409);
  assert.deepEqual(restored.replay(1).events.map(e => [e.cursor, e.sequence]), [[2, 3], [3, 2]]);
  assert.equal(restored.replay(1).reset, false);
  tick(86400000);
  assert.deepEqual(restored.replay(0), { cursor: 3, reset: true, events: [] });
  assert.equal((await restored.accept(first, 'fixture')).status, 410);
  assert.equal(openActivityStore(config).snapshot().events.length, 0);
});

test('heartbeats retain just the latest sample, force a reset on cursor gaps, and expire at 90s', async t => {
  const { store, journal, tick } = fixture(t);
  const start = journal.record('coding');
  await store.accept(start, 'fixture');
  tick(30000);
  const first = journal.heartbeat();
  await store.accept(first, 'fixture');
  tick(30000);
  await store.accept(journal.heartbeat(), 'fixture');
  assert.equal((await store.accept(first, 'fixture')).status, 409);
  assert.deepEqual(store.snapshot().events.map(e => e.cursor), [1, 3]);
  assert.equal(store.replay(1).reset, true);
  assert.equal(store.replay(2).reset, false);
  tick(1);
  const stale = journal.heartbeat();
  tick(90000);
  assert.equal((await store.accept(stale, 'fixture')).status, 409);
});

test('rate limits and failed storage cannot advance the acknowledged cursor', async t => {
  const { store, journal, config, file, tick } = fixture(t, { perMinute: 1 });
  const start = journal.record('writing');
  await store.accept(start, 'fixture');
  const end = journal.record('stopped');
  assert.equal((await store.accept(end, 'fixture')).status, 429);
  tick(60000);
  assert.equal((await store.accept(end, 'fixture')).status, 201);
  const bad = openActivityStore({ ...config, file: file + '.bad' });
  fs.mkdirSync(file + '.bad');
  assert.equal((await bad.accept(start, 'fixture')).status, 503);
  assert.equal(bad.snapshot().cursor, 0);
});

test('losing a reply after commit retries exactly once and requires a matching acknowledgement', async t => {
  const { store, journal, client, tick } = fixture(t);
  journal.record('writing');
  const calls = [];
  const pilot = activityClient({ ...client, fetch: async (url, init) => {
    calls.push([url, init.redirect, init.headers.Authorization]);
    const result = await store.accept(JSON.parse(init.body), 'fixture');
    if (calls.length === 1) throw Error('offline');
    return Response.json(result, { status: result.status });
  } });
  assert.equal((await journal.flush(pilot.send)).queued, 1);
  tick(1000);
  assert.equal((await journal.flush(pilot.send)).queued, 0);
  assert.equal(store.snapshot().cursor, 1);
  assert.deepEqual(calls, Array(2).fill([client.endpoint, 'error', 'Bearer fixture']));
  const wrong = activityClient({ ...client, fetch: async () => Response.json({ event: store.snapshot().events[0] }) });
  assert.equal(await wrong.send(journal.record('testing')), undefined);
});

test('only an enabled client may send to the pinned origin, and opt-out stops its clock', async t => {
  const { client, journal } = fixture(t);
  for (const endpoint of ['http://pilot.invalid', 'https://other.invalid', 'https://user@pilot.invalid', 'https://pilot.invalid/?a=b']) {
    assert.throws(() => activityClient({ ...client, endpoint }), /Untrusted/);
  }
  t.mock.timers.enable({ apis: ['setInterval'] });
  const calls = [];
  const fetch = async (_, init) => { calls.push(JSON.parse(init.body)); return Response.json({}, { status: 429 }); };
  const off = activityClient({ ...client, enabled: false, fetch });
  await off.send(journal.record('coding'));
  off.watch(journal);
  t.mock.timers.tick(30000);
  assert.equal(calls.length, 0);
  const on = activityClient({ ...client, fetch });
  on.watch(journal);
  t.mock.timers.tick(29999);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(1);
  assert.equal(calls[0].type, 'heartbeat');
  on.close();
  t.mock.timers.tick(60000);
  assert.equal(calls.length, 1);
});

test('revocation stops future requests and opt-out aborts a pending write', async t => {
  const { client, journal } = fixture(t);
  const event = journal.record('coding');
  let calls = 0;
  const revoked = activityClient({ ...client, fetch: async () => {
    calls++;
    return Response.json({}, { status: 401 });
  } });
  assert.equal(await revoked.send(event), 'rejected');
  assert.equal(await revoked.send(event), undefined);
  assert.equal(calls, 1);
  let aborted = false;
  const active = activityClient({ ...client, fetch: (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(Error('closed')); });
  }) });
  const pending = active.send(event);
  active.close();
  assert.equal(await pending, undefined);
  assert.equal(aborted, true);
});

test('revalidation precedes atomic duplicate handling and the verifier may be unavailable', async t => {
  const { journal, config, store } = fixture(t);
  const first = journal.record('writing');
  const attempts = await Promise.all([store.accept(first, 'fixture'), store.accept(first, 'fixture')]);
  assert.deepEqual(attempts.map(r => r.status), [201, 200]);
  assert.equal(store.snapshot().cursor, 1);
  const unavailable = openActivityStore({ ...config, verify: () => { throw Error('offline'); } });
  assert.equal((await unavailable.accept(first, 'fixture')).status, 503);
  assert.equal(unavailable.snapshot().cursor, 1);
});

test('a valid grant for a sibling session cannot submit the same task under another session ID', async t => {
  const { store, journal, grant } = fixture(t);
  const start = journal.record('writing');
  const sibling = fixture(t).journal;
  const other = sibling.record('writing');
  assert.notEqual(other.sessionId, grant.sessionId);
  assert.equal((await store.accept(other, 'fixture')).status, 403);
  assert.deepEqual(store.snapshot(), { cursor: 0, events: [] });
  assert.equal((await store.accept(start, 'fixture')).status, 201);
  assert.equal((await store.accept(other, 'fixture')).status, 403);
  assert.equal(store.snapshot().cursor, 1);
});

test('a matching body on a transient response is not a durable acknowledgement', async t => {
  const { client, journal, tick } = fixture(t);
  const event = journal.record('writing');
  const ack = { event: { ...event, who: 'ada', cursor: 1, acceptedAt: Date.parse(event.at) } };
  let status;
  const transport = activityClient({ ...client, fetch: async () => Response.json(ack, { status }) });
  t.after(() => transport.close());
  for (status of [202, 429, 503, 201]) {
    await journal.flush(transport.send);
    const [row] = journal.replay();
    assert.equal(row.event.id, event.id);
    assert.equal(row.status, status === 201 ? 'accepted' : 'queued');
    tick(60_000);
  }
  assert.equal(journal.stats().queued, 0);
});
