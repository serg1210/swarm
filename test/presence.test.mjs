import test from 'node:test';
import assert from 'node:assert/strict';
import { presence, reviewPresence, trackPresence } from '../src/presence.mjs';
import { checkIns, otherPulls } from '../site/live.mjs';
import { projectCard } from '../site/cards.mjs';
import { progressReporter } from '../src/worker.mjs';

const now = Date.parse('2026-12-12T12:00:00Z');
const ago = mins => new Date(now - mins * 60000).toISOString();
const thread = 'repos/serg1210/swarm/issues/120';
const signal = (id, body = 'Swarm active core codex coding', mins = 1) => ({
  id, issue_url: 'https://api.github.com/' + thread, user: { login: 'shared', id: 5 },
  updated_at: ago(mins), body,
});
const origin = () => 'git@github.com:serg1210/swarm.git';

test('three agents behind one login get distinct tiles and links without earning task credit', () => {
  const comments = [signal(1), signal(2), signal(3, 'Swarm active core claude reviewing'), signal(1)];
  const sessions = checkIns(comments, now);
  assert.equal(sessions.length, 3);
  assert.equal(new Set(sessions.map(e => e.url)).size, 3);
  assert.equal(sessions[2].status, 'Claude · reviewing');
  const tasks = [{ ref: 'core/a', title: 'A', state: 'm' }, { ref: 'core/b', title: 'B', state: 'o' }];
  const html = projectCard({ id: 'core', tasks, sessions }, { live: sessions });
  assert.equal(html.match(/class="signal w"/g).length, 3);
  assert.equal(html.match(/data-ref=/g).length, 2);
  assert.match(html, /50%/);
  assert.match(html, /<b>3<\/b> working now/);
  assert.match(html, /3 agents outside the queue/);
  assert.match(html, /issuecomment-3/);
  assert.equal(tasks[1].state, 'o');
});

test('only fresh, well-formed sessions in the designated thread count, using the GitHub clock', () => {
  const rows = checkIns([
    signal(1, undefined, 15), signal(2, undefined, -1), signal(3, 'Swarm active core codex coding\nmore'),
    signal(4, 'Swarm active core unknown typing'), { ...signal(5), issue_url: 'https://api.github.com/repos/other/repo/issues/120' },
    signal(6, 'Swarm active core codex coding ' + ago(-2), 20), signal(7, undefined, 14),
    signal(8, 'Swarm stopped core codex testing', 0), signal(8), signal(9, 'Swarm active gtm other testing', 1),
    { ...signal(10), user: {} }, { ...signal(11), updated_at: 'invalid' }, null,
  ], now);
  assert.deepEqual(rows.map(r => r.key), ['9', '7']);
  assert.equal(rows[0].project, 'gtm');
  assert.equal(rows[1].expires, now + 60000);
  assert.deepEqual(checkIns([signal(7, undefined, 14)], now + 60000), []);
});

test('other PRs are linked without becoming signals, signed submissions or duplicates', () => {
  const pr = number => ({ number, title: 'Improve the site', state: 'open' });
  assert.deepEqual(otherPulls([pr(1), pr(2), { ...pr(3), state: 'closed' }], [{ n: 2 }]),
    [{ n: 1, title: 'Improve the site', merged: null, url: 'https://github.com/serg1210/swarm/pull/1' }]);
  const merged = { ...pr(4), state: 'closed', merged_at: ago(6) };
  assert.equal(otherPulls([merged], [])[0].merged, ago(6));
  assert.deepEqual(checkIns([pr(1), merged], now), []);
});

test('CLI to dashboard lifecycle edits one comment and never publishes arbitrary text', async () => {
  const calls = [];
  const comment = signal(123);
  const api = async (method, endpoint, body) => {
    calls.push({ method, endpoint, body });
    if (endpoint === 'user') return { id: 5 };
    if (body) comment.body = body;
    return comment;
  };
  const cmd = (action, options = {}) => presence({ _: [action], ...options }, { origin, api });
  const { session } = await cmd('start', { agent: 'codex' });
  assert.equal(calls[0].endpoint, thread + '/comments');
  assert.equal(checkIns([comment], now)[0].status, 'Codex · coding');
  await cmd('pulse', { session, phase: 'testing' });
  assert.equal(checkIns([comment], now)[0].status, 'Codex · testing');
  await cmd('stop', { session });
  assert.equal(checkIns([comment], now).length, 0);
  await assert.rejects(cmd('pulse', { session }));
  await assert.rejects(cmd('start', { agent: 'private text' }));
  await assert.rejects(cmd('start', { 'dry-run': true }));
  await assert.rejects(cmd('stop', { session: '../issues/1' }));
  await assert.rejects(presence({ _: ['start'] }, { origin: () => 'https://github.com/fork/swarm', api }));
  assert.deepEqual(calls.filter(c => c.method !== 'GET').map(c => c.method), ['POST', 'PATCH', 'PATCH']);
  assert.ok(calls.filter(c => c.method === 'PATCH').every(c => c.endpoint === 'repos/serg1210/swarm/issues/comments/123'));
});

test('a public comment number cannot redirect an edit or change someone else’s signal', async () => {
  for (const c of [{ ...signal(12), issue_url: 'other' }, { ...signal(12), user: { id: 9 } }, signal(12, 'a normal comment')]) {
    const methods = [];
    const api = async (method, endpoint) => { methods.push(method); return endpoint === 'user' ? { id: 5 } : c; };
    await assert.rejects(presence({ _: ['stop'], session: 12 }, { api }), /own active/);
    assert.ok(methods.every(method => method === 'GET'));
  }
});

test('reviews only signal in this repo, never on dry runs, and close even during a slow start', async () => {
  const args = { repo: { github: 'serg1210/swarm' }, sub: { taskRef: 'core/check' }, runner: { name: 'claude' }, opts: {} };
  const sent = [];
  const api = async (method, endpoint, body) => { sent.push(body); return signal(4, body); };
  assert.equal(reviewPresence({ ...args, opts: { dryRun: true } }, api), undefined);
  assert.equal(reviewPresence({ ...args, repo: {} }, api), undefined);
  const r = reviewPresence(args, api);
  await Promise.all([r.stop(), r.stop()]);
  assert.equal(sent.length, 2);
  assert.match(sent[0], /^Swarm active core claude reviewing /);
  assert.match(sent[1], /^Swarm stopped core claude reviewing /);
  const broken = reviewPresence(args, async () => { throw Error('offline'); });
  await broken.stop();
});

test('the watcher refreshes one session and stops after its pending heartbeat', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const watcher = trackPresence({ project: 'core', agent: 'codex', phase: 'coding' },
    async (method, path, body) => { sent.push(body); return signal(44); });
  await watcher.ready;
  t.mock.timers.tick(300000);
  await watcher.stop();
  t.mock.timers.tick(300000);
  assert.equal(sent.length, 3);
  assert.match(sent[1], /^Swarm active/);
  assert.match(sent[2], /^Swarm stopped/);
});

test('a long-running claimed step emits a heartbeat without reviving final steps', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const sent = [];
  const report = progressReporter({ progress: (_, update) => sent.push(update) }, { issue: 1 }, { runner: 'codex' });
  report('writing', { attempt: 2 });
  report.heartbeat();
  t.mock.timers.tick(300000);
  report.heartbeat();
  assert.deepEqual(sent[0], sent[1]);
  report('held');
  t.mock.timers.tick(300000);
  report.heartbeat();
  assert.equal(sent.length, 3);
});

test('interactive agents report one public session until exit even if the initial post is slow', async () => {
  const { EventEmitter } = await import('node:events');
  const calls = [];
  const child = new EventEmitter();
  const launch = (cmd, args, opts) => {
    assert.equal(cmd, 'claude');
    assert.deepEqual(args, []);
    assert.equal(opts.shell, false);
    assert.equal(opts.env.SWARM_PRESENCE_ACTIVE, '1');
    queueMicrotask(() => { child.emit('spawn'); child.emit('exit', 0); });
    return child;
  };
  const api = async (method, path, body) => { calls.push({ method, path, body }); await Promise.resolve(); return signal(44); };
  const run = agent => presence({ _: ['run'], agent }, { api, launch, origin });
  await assert.rejects(run('arbitrary command'), /Choose/);
  assert.deepEqual(await run('claude'), { agent: 'claude', code: 0, watching: false });
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH']);
  assert.match(calls[0].body, /^Swarm active core claude coding /);
  assert.match(calls[1].body, /^Swarm stopped core claude coding /);
  assert.ok(calls[1].path.endsWith('/44'));
  const missing = () => { queueMicrotask(() => child.emit('error', Error('missing binary'))); return child; };
  await assert.rejects(presence({ _: ['run'], agent: 'codex' }, { api, launch: missing, origin }), /missing binary/);
  assert.equal(calls.length, 2);
});

test('a launcher recovers from a DNS outage on its next heartbeat, then edits just that session', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const watcher = trackPresence({ project: 'core', agent: 'codex', phase: 'coding' },
    async (method, path, body) => {
      sent.push({ method, path, body });
      if (sent.length === 1) throw new Error('dial tcp: lookup api.github.com: no such host');
      return signal(77, body);
    });
  await assert.rejects(watcher.ready, /no such host/);
  t.mock.timers.tick(300000);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(300000);
  await watcher.stop();
  t.mock.timers.tick(900000);
  assert.deepEqual(sent.map(c => c.method), ['POST', 'POST', 'PATCH', 'PATCH']);
  assert.ok(sent.slice(2).every(c => c.path === 'repos/serg1210/swarm/issues/comments/77'));
  assert.match(sent.at(-1).body, /^Swarm stopped core codex coding /);
});

test('never retry a denied check-in or start a new session after shutdown', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  for (const reason of ['HTTP 403', 'dial tcp: connect: connection refused']) {
    let count = 0;
    const watcher = trackPresence({ project: 'core', agent: 'codex', phase: 'coding' },
      async () => { count++; throw Error(reason); });
    await assert.rejects(watcher.ready);
    t.mock.timers.tick(reason === 'HTTP 403' ? 1800000 : 300000);
    await watcher.stop();
    assert.equal(count, 1);
  }
});

test('a lost reply does not create duplicate blue tiles during the original signal lifetime', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now });
  const sent = [];
  const watcher = trackPresence({ project: 'core', agent: 'claude', phase: 'reviewing' },
    async (method, path, body) => {
      sent.push(method);
      if (sent.length === 1) throw Error('error connecting to api.github.com');
      return signal(78, body);
    });
  await assert.rejects(watcher.ready);
  t.mock.timers.tick(600000);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, ['POST']);
  t.mock.timers.tick(300000);
  await new Promise(resolve => setImmediate(resolve));
  await watcher.stop();
  assert.deepEqual(sent, ['POST', 'POST', 'PATCH']);
});
