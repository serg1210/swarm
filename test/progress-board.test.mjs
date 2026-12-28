// Live progress on the GitHub board: one signed comment per claim, edited in place, which never
// changes who holds a task and never fails the task when GitHub does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { GitHubBoard, parseMarker, resolveClaims } from '../src/board/github.mjs';
import { fingerprint, signDoc } from '../src/identity.mjs';
import { pageForReuse, projectRows } from '../site/activity.mjs';
import { liveFeed, activeClaims, workingNow, taskActivity } from '../site/live.mjs';
import { liveProject } from '../site/cards.mjs';
import { agentLine, projectLayers } from '../site/project-list.mjs';
import { progressReporter } from '../src/worker.mjs';

function identity(handle) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { handle, publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
}

/** A board whose REST calls land in `calls`; `fail` makes every call throw. */
function board(id, { fail = false } = {}) {
  const b = new GitHubBoard({ repo: 'o/r', mirror: { projects: [], branch: 'main', dir: '/nonexistent' }, identity: id });
  b.calls = [];
  b.api = async (method, endpoint, body) => {
    b.calls.push({ method, endpoint, body });
    if (fail) throw new Error('gh: network down');
    return method === 'POST' ? { id: 777, html_url: 'comment' } : {};
  };
  return b;
}

const handle = { issue: { number: 5 }, task: 'core/x' };

test('progress: one comment per claim, then edited in place', async () => {
  const id = identity('w');
  const b = board(id);
  await b.progress(handle, { phase: 'claimed', status: 'Claimed, agent claude starting', step: 1, total: 5 });
  await b.progress(handle, { phase: 'writing', status: 'Agent claude writing, attempt 1', step: 2, total: 5 });
  await b.progress(handle, { phase: 'checking', status: 'Running check: unit-tests', step: 3, total: 5 });
  assert.deepEqual(b.calls.map((c) => [c.method, c.endpoint]), [
    ['POST', 'repos/o/r/issues/5/comments'],
    ['PATCH', 'repos/o/r/issues/comments/777'],
    ['PATCH', 'repos/o/r/issues/comments/777'],
  ]);
  const body = b.calls.at(-1).body.body;
  assert.match(body, /<!-- swarm:progress [A-Za-z0-9+/=]+ -->/);
  const doc = parseMarker(body, 'core/x');
  assert.ok(doc, 'the marker is signed and verifies');
  assert.equal(doc.kind, 'progress');
  assert.equal(doc.phase, 'checking');
  assert.equal(doc.status, 'Running check: unit-tests');
  assert.equal(doc.step, 3);
  assert.equal(doc.total, 5);
  assert.equal(doc.signer.id, id.id);
  assert.ok(doc.ts);
  assert.equal(parseMarker(body, 'core/other'), null, 'a marker counts only for its own task');
});

test('progress: a failing GitHub never rejects', async () => {
  const b = board(identity('w'), { fail: true });
  await b.progress(handle, { phase: 'writing', status: 'Agent claude writing, attempt 1', step: 2, total: 5 });
  await b.progress(handle, { phase: 'verified', status: 'Verified', step: 4, total: 5 });
  assert.equal(b.calls.length, 2);
  await b.progress(null, { phase: 'writing', status: 's' }); // a dry run has no issue
});

test('progress: resolveClaims ignores progress comments', () => {
  const id = identity('w');
  const t = Date.now() - 60_000;
  const marker = (kind, fields) => `<!-- swarm:${kind} ${Buffer.from(JSON.stringify(signDoc({ kind, task: 'core/x', ...fields, ts: new Date(t).toISOString() }, id))).toString('base64')} -->`;
  const comments = [
    { id: 1, body: marker('claim', {}), createdAt: new Date(t).toISOString() },
    { id: 2, body: marker('progress', { phase: 'released', status: 'Task given back', failedStep: 'unit-tests' }), createdAt: new Date(t + 1000).toISOString() },
  ];
  const r = resolveClaims(comments, { taskRef: 'core/x', ttlMinutes: 90, knownSteps: ['unit-tests'] });
  assert.deepEqual(r.live.map((c) => c.worker), [id.id]);
  assert.deepEqual(r.failures, {});
});

test('progress: the worker throttles updates and survives a broken board', () => {
  const sent = [];
  const fake = { progress: (claim, p) => sent.push(p) };
  const report = progressReporter(fake, handle, { runner: 'claude', checks: ['unit-tests', 'task-1'] });
  report('claimed');
  report('writing', { attempt: 1 });
  report('writing', { attempt: 1 }); // nothing changed
  report('writing', { attempt: 2 }); // too soon after the last edit
  report('checking', { check: 'task-1' });
  report('verified');
  assert.deepEqual(sent.map((p) => [p.phase, p.step, p.total]), [['claimed', 1, 6], ['writing', 2, 6], ['checking', 4, 6], ['verified', 5, 6]]);
  assert.equal(sent[2].status, 'Running check: task-1');

  const broken = progressReporter({ progress: () => { throw new Error('boom'); } }, handle, { runner: 'claude' });
  assert.doesNotThrow(() => broken('claimed'));
  const rejecting = progressReporter({ progress: () => Promise.reject(new Error('boom')) }, handle, { runner: 'claude' });
  assert.doesNotThrow(() => rejecting('claimed'));
  assert.doesNotThrow(() => progressReporter({}, handle)('claimed'), 'a board without progress');
  assert.doesNotThrow(() => progressReporter(fake, { dry: true })('claimed'), 'a dry run has no issue');
});

test('a progress comment counts only from the account that holds the claim', async () => {
  const { liveFeed } = await import('../site/live.mjs');
  const doc = { kind: 'progress', task: 'core/x', signer: { id: 'abcdef0123456789' }, status: 'Writing the change', phase: 'writing' };
  const body = `<!-- swarm:progress ${Buffer.from(JSON.stringify(doc)).toString('base64')} -->`;
  const at = new Date().toISOString();
  const claims = [{ ref: 'core/x', key: 'abcdef0123456789', who: 'alice' }];
  assert.equal(liveFeed([{ body, updated_at: at, user: { login: 'mallory' } }], { claims }).length, 0, 'a copied key from another account is ignored');
  assert.equal(liveFeed([{ body, updated_at: at, user: { login: 'alice' } }], { claims }).length, 1);
});

test('a copied claim from another account cannot hide the real worker', async () => {
  const { liveFeed } = await import('../site/live.mjs');
  const doc = { kind: 'progress', task: 'core/x', signer: { id: 'abcdef0123456789' }, status: 'Writing the change', phase: 'writing' };
  const body = `<!-- swarm:progress ${Buffer.from(JSON.stringify(doc)).toString('base64')} -->`;
  const at = new Date().toISOString();
  const claims = [{ ref: 'core/x', key: 'abcdef0123456789', who: 'alice' }, { ref: 'core/x', key: 'abcdef0123456789', who: 'mallory' }];
  assert.equal(liveFeed([{ body, updated_at: at, user: { login: 'alice' } }], { claims }).length, 1);
});

test('signed worker comments reach Activity and the task row after POST and PATCH and stop on submission', async () => {
  const worker = identity('alex');
  const b = board(worker);
  const now = Date.now();
  const t = new Date(now - 20000).toISOString();
  const claim = { kind: 'claimed', id: 1, key: worker.id, who: 'alex', ref: handle.task, t, ttl: 90 };
  const source = { id: 777, created_at: t, issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/5', user: { login: 'alex' } };
  for (const [phase, status] of [['claimed', 'Claimed, agent claude starting'], ['checking', 'Running check: unit-tests'], ['submitted', 'Pull request #9 opened']]) {
    await b.progress(handle, { phase, status, step: b.calls.length + 1, total: 3 });
    const comment = { ...source, body: b.calls.at(-1).body.body, updated_at: new Date(now - 5000 + b.calls.length * 1000).toISOString() };
    const comments = projectRows('comments', pageForReuse('comments', [comment]));
    assert.deepEqual(liveFeed(comments, { now, claims: [{ ...claim, who: 'someone-else' }] }), []);
    const updates = liveFeed(comments, { now, claims: [claim] });
    const working = workingNow(activeClaims([claim], now), updates, now);
    const project = { id: 'core', name: 'Core', tasks: [{ ref: handle.task, title: 'Tests', state: 'open' }] };
    const p = { ...project, ...liveProject(project, { forecast: () => null, now, working }) };
    // As on the page, only a task that is still in progress has a live line.
    const live = taskActivity(p.tasks, updates).filter(e => p.tasks.some(t => t.ref === e.ref && t.state === 'w'));
    const activity = live.map(e => agentLine(e, 'Tests')).join('');
    const tasks = projectLayers(p, { state: 'w', live });
    if (phase === 'submitted') {
      assert.doesNotMatch(activity + tasks, /data-line=/);
      assert.doesNotMatch(tasks, new RegExp(status + '|Running check'));
    }
    else {
      assert.ok(activity.includes('<span class="sub">' + status));
      assert.match(activity, /issuecomment-777/);
      assert.equal(activity.match(/data-line=/g).length, 1);
      assert.ok(tasks.includes('Tests<span class="sub">' + status + ', step '));
    }
  }
});

test('a resumed Cowork or shell task edits only the signed comment for its own claim', async () => {
  const { sessionProgress } = await import('../src/session.mjs');
  const worker = identity('tester');
  const ref = 'core/x';
  const marker = (kind, fields) => '<!-- swarm:' + kind + ' ' +
    Buffer.from(JSON.stringify(signDoc({ kind, task: ref, ...fields }, worker))).toString('base64') + ' -->';
  const log = [
    { id: 1, body: marker('claim'), user: { login: 'tester' } },
    { id: 2, body: marker('progress', { claimId: 1 }), user: { login: 'tester' } },
    { id: 3, body: marker('claim'), user: { login: 'tester' } },
    { id: 4, body: marker('progress', { claimId: 3 }), user: { login: 'other' } },
  ];
  const calls = [];
  const hub = () => {
    const b = board(worker);
    b.api = async (method, url, payload) => {
      if (method === 'GET') return log;
      calls.push([method, url]);
      if (method === 'POST') {
        log.push({ id: 5, user: { login: 'tester' }, body: payload.body });
        return { id: 5 };
      }
      log.at(-1).body = payload.body;
    };
    return b;
  };
  const session = { id: 'private-session', agent: { runner: 'connector:cowork' },
    claim: { task: ref, issue: { number: 12 }, commentId: 3 } };
  const project = { verify: [{ name: 'unit' }] }, task = { ref, verify: [] };
  const start = sessionProgress(session, hub(), project, task, true);
  start('writing', { attempt: 1 });
  await new Promise(resolve => setImmediate(resolve));
  const doc = () => parseMarker(log.at(-1).body, ref);
  assert.equal(doc().agent, 'Claude Cowork');
  assert.equal(doc().claimId, 3);
  assert.equal(doc().phase, 'writing');
  assert.ok(!JSON.stringify(doc()).includes(session.id));
  // Crossing a process boundary loses the in-memory queue.
  const resume = sessionProgress({ ...session, id: 'restart', agent: { runner: 'shell:codex' } }, hub(), project, task);
  resume('checking', { check: 'unit' });
  resume('verified');
  resume('submitted', { pr: 42 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(doc().phase, 'submitted');
  assert.equal(doc().agent, 'Codex');
  assert.equal(doc().step, 5);
  assert.equal(log.length, 5);
  assert.equal(calls[0][0], 'POST');
  assert.deepEqual(calls.slice(1), Array(3).fill(['PATCH', 'repos/o/r/issues/comments/5']));
});

test('session progress keeps arbitrary agent names and private input off the board', async () => {
  const { sessionProgress } = await import('../src/session.mjs');
  const sent = [];
  const session = { id: 'not-public', agent: { runner: 'connector:private/path' }, claim: handle };
  const publish = sessionProgress(session, { progress: (_, p) => sent.push(p) }, { verify: [] }, { verify: [] });
  publish('writing');
  publish('held');
  assert.equal(sent[0].agent, 'Agent');
  assert.doesNotMatch(JSON.stringify(sent), /private|not-public|connector:/);
  assert.equal(sent.at(-1).phase, 'held');
});

test('a long step refreshes at one minute and stops after release', t => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const sent = [];
  const report = progressReporter({ progress: (_, update) => sent.push(update) }, handle, { runner: 'codex' });
  report('writing');
  now = 59999;
  report.heartbeat();
  assert.equal(sent.length, 1);
  now++;
  report.heartbeat();
  report('checking', { check: 'unit' });
  now += 60000;
  report.heartbeat();
  report('released');
  now += 60000;
  report.heartbeat();
  assert.deepEqual(sent.map(s => s.phase), ['writing', 'writing', 'checking', 'checking', 'released']);
});

test('fast check transitions and throttled retries never replay a stale step on heartbeat', t => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const sent = [];
  const report = progressReporter({ progress: (_, p) => sent.push(p) }, handle, { runner: 'codex', checks: ['lint', 'integration'] });
  report('writing', { attempt: 1 });
  report('writing', { attempt: 2 });
  now = 60000;
  report.heartbeat();
  assert.match(sent.at(-1).status, /attempt 2/);
  report('checking', { check: 'lint' });
  now += 2000;
  report('checking', { check: 'integration' });
  now += 60000;
  report.heartbeat();
  assert.deepEqual(sent.slice(-3).map(p => p.step), [3, 4, 4]);
  assert.equal(sent.at(-1).status, 'Running check: integration');
});

test('legacy shell sessions with no claim ID never create a new comment per pulse', async () => {
  const worker = identity('legacy');
  for (let i = 0; i < 3; i++) {
    const b = board(worker);
    await b.progress({ ...handle, resumeProgress: true }, { phase: 'writing', status: 'Writing' });
    assert.equal(b.calls.length, 0);
  }
});
