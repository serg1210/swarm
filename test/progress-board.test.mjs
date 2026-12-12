// Live progress on the GitHub board: one signed comment per claim, edited in place, which never
// changes who holds a task and never fails the task when GitHub does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { GitHubBoard, parseMarker, resolveClaims } from '../src/board/github.mjs';
import { fingerprint, signDoc } from '../src/identity.mjs';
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
