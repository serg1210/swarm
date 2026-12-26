import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitHubBoard, parseMarker } from '../../../../src/board/github.mjs';
import { fingerprint } from '../../../../src/identity.mjs';
import { setProgressSink } from '../../../../src/util.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gh-retry-')));
const oldPath = process.env.PATH;
const shown = [];
setProgressSink((line) => shown.push(line));
test.after(() => {
  process.env.PATH = oldPath;
  fs.rmSync(tmp, { recursive: true, force: true });
});

// A `gh` with one repository in a file. `faults` are answered first, in order, by the first call each one matches.
const state = path.join(tmp, 'state.json');
const read = () => JSON.parse(fs.readFileSync(state, 'utf8'));
fs.writeFileSync(path.join(tmp, 'gh'), `#!${process.execPath}
const fs = require('fs');
const file = ${JSON.stringify(state)};
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const [, , method, endpoint] = process.argv.slice(2);
const call = method + ' ' + endpoint;
s.calls.push(call);
const at = s.faults.findIndex((f) => call.includes(f.on) && (!f.after || s.comments.length >= f.after));
let out, error;
if (at >= 0) error = s.faults.splice(at, 1)[0].error;
else if (method === 'GET' && endpoint.includes('/pulls?')) out = [];
else if (method === 'GET' && endpoint.includes('/comments')) out = s.comments;
else if (method === 'GET' && endpoint.includes('/issues?')) out = [{ number: 5, title: '[swarm] core/x: T', body: '', comments: s.comments.length, author_association: 'OWNER', user: { login: 'o' }, html_url: 'u' }];
else if (method === 'POST') {
  const row = { id: 100 + s.comments.length, body: JSON.parse(fs.readFileSync(0, 'utf8')).body, created_at: new Date().toISOString(), author_association: 'NONE', user: { login: 'w' } };
  s.comments.push(row);
  out = row;
} else out = {};
fs.writeFileSync(file, JSON.stringify(s));
if (error) { process.stderr.write(error + '\\n'); process.exitCode = 1; }
else process.stdout.write(JSON.stringify(out));
`, { mode: 0o755 });
process.env.PATH = tmp + path.delimiter + oldPath;

const SLOW = 'gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)';
const SPENT = 'gh: API rate limit exceeded for user ID 1. (HTTP 403)';
const DOWN = 'gh: Bad Gateway (HTTP 502)';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const identity = { handle: 'w', publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
const task = { id: 'x', ref: 'core/x', title: 'T', paths: ['src/x.mjs'], verify: [], status: 'ready' };
const project = { id: 'core', verify: [], replication: 1, claimTtlMinutes: 90, tasks: [task] };

/** A board on the fake `gh`, with the waits it asked for instead of waiting. */
function board(faults) {
  fs.writeFileSync(state, JSON.stringify({ calls: [], comments: [], faults }));
  shown.length = 0;
  const b = new GitHubBoard({ repo: 'o/r', mirror: { projects: [project], branch: 'main', dir: tmp }, identity });
  b.waits = [];
  b.wait = async (ms) => void b.waits.push(ms);
  return b;
}
const times = (n, on, error, more) => Array.from({ length: n }, () => ({ on, error, ...more }));
const kinds = () => read().comments.map((c) => parseMarker(c.body, 'core/x')?.kind);

test('one bad answer while a claim is confirmed does not strand the task', async () => {
  // The claim comment is posted, then the first read of the board after it fails.
  const b = board([{ on: 'GET repos/o/r/issues?', error: DOWN, after: 1 }]);
  let handle;
  await assert.doesNotReject(async () => (handle = await b.claim({ project, task })));
  assert.equal(handle.task, 'core/x');
  assert.deepEqual(kinds(), ['claim']);
  assert.deepEqual(b.waits, [1000]);
});

test('a comment GitHub refused for being too fast is posted once, later', async () => {
  const b = board(times(2, 'POST repos/o/r/issues/5/comments', SLOW));
  let handle;
  await assert.doesNotReject(async () => (handle = await b.claim({ project, task })));
  assert.equal(handle.commentId, 100);
  assert.deepEqual(kinds(), ['claim']);
  assert.deepEqual(b.waits, [20_000, 40_000]);
  assert.ok(shown.length >= 1, 'a long wait is announced');

  // A release is what gives the task to the next worker, so it gets through as well.
  fs.writeFileSync(state, JSON.stringify({ ...read(), faults: times(1, 'POST', SLOW) }));
  await b.release(handle, { failedStep: 'agent' });
  assert.deepEqual(kinds(), ['claim', 'release']);
});

test('tries are bounded, and the last error is the one GitHub gave', async () => {
  let b = board(times(9, 'GET', DOWN));
  await assert.rejects(b.api('GET', 'repos/o/r'), /HTTP 502/);
  assert.deepEqual(b.waits, [1000, 2000, 4000]);
  assert.equal(read().calls.length, 4);

  b = board(times(9, 'POST', SLOW));
  await assert.rejects(b.api('POST', 'repos/o/r/pulls', { title: 't' }), /secondary rate limit/);
  assert.deepEqual(b.waits, [20_000, 40_000, 60_000]);
  assert.equal(read().calls.length, 4);
});

test('a write GitHub may already have made is never sent twice', async () => {
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    for (const error of [DOWN, 'gh: HTTP 503', 'gh: Gateway Timeout (HTTP 504)']) {
      const b = board([{ on: method, error }]);
      await assert.rejects(b.api(method, 'repos/o/r/pulls', {}), /HTTP 50/);
      assert.equal(read().calls.length, 1);
      assert.deepEqual(b.waits, []);
    }
  }
});

test('an answer that waiting cannot change is reported at once', async () => {
  for (const error of [SPENT, 'gh: Not Found (HTTP 404)', 'gh: Resource not accessible by integration (HTTP 403)', 'gh: Validation Failed (HTTP 422)', 'gh: Bad credentials (HTTP 401)']) {
    const b = board([{ on: 'GET', error }]);
    await assert.rejects(b.api('GET', 'repos/o/r'));
    assert.equal(read().calls.length, 1, error);
    assert.deepEqual(b.waits, []);
  }
});

test('a progress update is sent once and never waits', async () => {
  const b = board(times(2, 'repos/o/r', SLOW));
  await b.progress({ issue: { number: 5 }, task: 'core/x' }, { phase: 'writing', status: 'Agent writing, attempt 1', step: 2, total: 5 });
  assert.equal(read().calls.length, 1);
  // A one-shot `swarm task pulse` reads the task log first.
  await b.progress({ issue: { number: 5 }, task: 'core/x', commentId: 9, resumeProgress: true }, { phase: 'writing', status: 'Agent writing, attempt 1', step: 2, total: 5 });
  assert.equal(read().calls.length, 2);
  assert.deepEqual(b.waits, []);
});

test('each brief outage is retried for a read, a 429 for any call, and the board really waits', async () => {
  for (const code of [500, 502, 503, 504]) {
    const b = board([{ on: 'GET', error: `gh: HTTP ${code}` }]);
    await assert.doesNotReject(b.api('GET', 'repos/o/r'), String(code));
    assert.deepEqual(b.waits, [1000]);
  }
  const b = board([{ on: 'POST', error: SLOW.replace('403', '429') }]);
  await assert.doesNotReject(b.api('POST', 'repos/o/r/issues/5/comments', { body: 'x' }));
  assert.deepEqual(b.waits, [20_000]);
  const start = performance.now();
  await GitHubBoard.prototype.wait.call(b, 50);
  assert.ok(performance.now() - start >= 40, 'wait() takes the time it is given');
});
