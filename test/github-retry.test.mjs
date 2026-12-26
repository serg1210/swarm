// A brief GitHub outage or a "slow down" answer is waited out; nothing else is ever repeated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitHubBoard, parseMarker } from '../src/board/github.mjs';
import { fingerprint } from '../src/identity.mjs';
import { setProgressSink } from '../src/util.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'github-retry-')));
const oldPath = process.env.PATH;
const shown = [];
setProgressSink((line) => shown.push(line));
test.after(() => {
  setProgressSink(null);
  process.env.PATH = oldPath;
  fs.rmSync(tmp, { recursive: true, force: true });
});

// A `gh` that keeps one task issue in a file. Each fault answers the first call that contains its
// `on`, once: `error` fails the call, `raw` succeeds with that text.
const file = path.join(tmp, 'state.json');
const state = () => JSON.parse(fs.readFileSync(file, 'utf8'));
fs.writeFileSync(path.join(tmp, 'gh'), `#!${process.execPath}
const fs = require('fs');
const s = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
const args = process.argv.slice(2);
const call = args[2] + ' ' + args[3];
const body = args.includes('--input') ? fs.readFileSync(0, 'utf8') : '';
s.calls.push({ call, body });
const at = s.faults.findIndex((f) => call.includes(f.on) && s.comments.length >= (f.after || 0));
const fault = at < 0 ? null : s.faults.splice(at, 1)[0];
let out = {};
if (!fault && call.startsWith('POST') && call.endsWith('/comments')) {
  out = { id: 100 + s.comments.length, body: JSON.parse(body).body, created_at: new Date().toISOString(), user: { login: 'w' } };
  s.comments.push(out);
} else if (call.includes('/comments?')) out = s.comments;
else if (call.includes('/pulls?')) out = [];
else if (call.includes('/issues?')) out = [{ number: 5, title: '[swarm] core/x: T', body: '', comments: s.comments.length, author_association: 'OWNER', user: { login: 'o' } }];
fs.writeFileSync(${JSON.stringify(file)}, JSON.stringify(s));
if (fault?.error) { process.stderr.write('gh: ' + fault.error + '\\n'); process.exitCode = 1; }
else process.stdout.write(fault?.raw ?? JSON.stringify(out));
`, { mode: 0o755 });
process.env.PATH = tmp + path.delimiter + oldPath;

const LIMITED = 'You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)';
const DOWN = 'Bad Gateway (HTTP 502)';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const identity = { handle: 'w', publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
const task = { id: 'x', ref: 'core/x', title: 'T', paths: ['src/x.mjs'], verify: [], status: 'ready' };
const project = { id: 'core', verify: [], replication: 1, claimTtlMinutes: 90, tasks: [task] };

/** A board on the fake `gh` that records the waits it asks for instead of waiting. */
function board(...faults) {
  fs.writeFileSync(file, JSON.stringify({ calls: [], comments: [], faults }));
  shown.length = 0;
  const b = new GitHubBoard({ repo: 'o/r', mirror: { projects: [project], branch: 'main', dir: tmp }, identity });
  b.waits = [];
  b.wait = async (ms) => void b.waits.push(ms);
  return b;
}
const kinds = () => state().comments.map((c) => parseMarker(c.body, task.ref)?.kind);

test('a claim survives a failed read after its comment, and a refused release is still posted', async () => {
  const b = board({ on: 'GET repos/o/r/issues?', error: DOWN, after: 1 });
  const handle = await b.claim({ project, task });
  assert.equal(handle?.commentId, 100);
  assert.deepEqual(b.waits, [1000]);
  assert.deepEqual(shown, [], 'a wait of a second or two is not worth a line');

  fs.writeFileSync(file, JSON.stringify({ ...state(), faults: [{ on: 'POST', error: LIMITED }] }));
  await b.release(handle);
  assert.deepEqual(kinds(), ['claim', 'release']);
  assert.deepEqual(b.waits, [1000, 20_000]);
});

test('a refused write is repeated with the same body, and each long wait is announced', async () => {
  const b = board({ on: 'POST', error: LIMITED }, { on: 'POST', error: LIMITED.replace('403', '429') });
  await b.api('POST', 'repos/o/r/pulls', { title: 't' });
  assert.deepEqual(state().calls, Array(3).fill({ call: 'POST repos/o/r/pulls', body: '{"title":"t"}' }));
  assert.deepEqual(b.waits, [20_000, 40_000]);
  assert.equal(shown.length, 2);
});

test('both kinds of failure share three more tries, and the last error is thrown', async () => {
  const b = board(...[DOWN, 'HTTP 503', LIMITED, 'Gateway Timeout (HTTP 504)', DOWN].map((error) => ({ on: 'GET', error })));
  await assert.rejects(b.api('GET', 'repos/o/r'), /^Error: gh api -X GET repos\/o\/r .*\ngh: Gateway Timeout \(HTTP 504\)$/);
  assert.equal(state().calls.length, 4);
  assert.deepEqual(b.waits, [1000, 2000, 60_000]);
});

test('a write that may have been made, and an answer that will not change, are never repeated', async () => {
  const once = [
    ...['POST', 'PATCH', 'PUT', 'DELETE'].map((method) => [method, { error: DOWN }]),
    ...['API rate limit exceeded for user ID 1. (HTTP 403)', 'Bad credentials (HTTP 401)', 'Resource not accessible by integration (HTTP 403)', 'Not Found (HTTP 404)', 'Validation Failed (HTTP 422)', 'Not Implemented (HTTP 501)'].map((error) => ['GET', { error }]),
    // The call succeeded: what its answer says is not a reason to make it again.
    ['POST', { raw: 'secondary rate limit' }],
  ];
  for (const [method, fault] of once) {
    const b = board({ on: method, ...fault });
    await assert.rejects(b.api(method, 'repos/o/r/pulls', method === 'GET' ? undefined : {}));
    assert.equal(state().calls.length, 1, `${method} ${JSON.stringify(fault)}`);
    assert.deepEqual(b.waits, []);
  }
});

test('progress sends its read, its comment and its edit once each', async () => {
  const update = { phase: 'writing', status: 'Agent writing' };
  const b = board();
  const handle = await b.claim({ project, task });
  const attempt = async (on, target) => {
    const before = state().calls.length;
    fs.writeFileSync(file, JSON.stringify({ ...state(), faults: [{ on, error: LIMITED }] }));
    await b.progress(target, update);
    assert.deepEqual(state().calls.slice(before).map((c) => c.call.split(' ')[0]), [on]);
  };
  await attempt('GET', { ...handle, resumeProgress: true });
  await attempt('POST', handle);
  await b.progress(handle, update);
  await attempt('PATCH', handle);
  assert.deepEqual(kinds(), ['claim', 'progress']);
  assert.deepEqual(b.waits, []);
});
