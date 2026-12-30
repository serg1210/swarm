import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readHistory, summarizeHistory, lastProblem } from '../src/history.mjs';

test('readHistory returns [] for a missing file and skips malformed lines', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-'));
  assert.deepEqual(readHistory(path.join(dir, 'nope.jsonl')), []);
  const file = path.join(dir, 'h.jsonl');
  fs.writeFileSync(file, '{"task":"a/b","status":"submitted"}\nnot json\n\n{"task":"a/c","status":"failed"}\n');
  assert.deepEqual(readHistory(file).map((e) => e.task), ['a/b', 'a/c']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('summarizeHistory totals by status and runner, tolerating missing usage', () => {
  const s = summarizeHistory([
    { task: 'a/1', status: 'submitted', runner: 'claude', usage: { costUsd: 1.004 } },
    { task: 'a/2', status: 'failed', runner: 'claude', usage: { costUsd: 0.5 } },
    { task: 'a/3', status: 'submitted', runner: 'codex' },
  ]);
  assert.equal(s.submitted, 2);
  assert.equal(s.failed, 1);
  assert.equal(s.costUsd, 1.5);
  assert.deepEqual(s.byRunner.claude, { submitted: 1, failed: 1, costUsd: 1.5 });
  assert.deepEqual(s.byRunner.codex, { submitted: 1, failed: 0, costUsd: 0 });
  assert.deepEqual(summarizeHistory([]), { submitted: 0, failed: 0, costUsd: 0, byRunner: {} });
});

test('summarizeHistory counts runs that could not start as blocked, only where there are any', () => {
  const s = summarizeHistory([
    { task: 'a/1', status: 'failed', runner: 'claude', usage: { costUsd: 0.5 } },
    { status: 'failed', runner: 'claude', setup: true },
    { task: 'a/2', status: 'failed', runner: 'claude', setup: true, usage: { costUsd: 0.25 } },
    { task: 'a/3', status: 'failed', runner: 'codex', setup: false },
    { task: 'a/4', status: 'submitted', runner: 'codex', setup: true },
  ]);
  assert.deepEqual(s, {
    submitted: 1, failed: 2, blocked: 2, costUsd: 0.75,
    byRunner: { claude: { submitted: 0, failed: 1, blocked: 2, costUsd: 0.75 }, codex: { submitted: 1, failed: 1, costUsd: 0 } },
  });
});

test('swarm history prints blocked runs apart from failed ones', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hist-'));
  const show = (entries) => {
    fs.writeFileSync(path.join(home, 'history.jsonl'), entries.map((e) => JSON.stringify(e)).join('\n'));
    const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
    return execFileSync(process.execPath, [bin, 'history'], { env: { ...process.env, NO_COLOR: '1', SWARM_HOME: home }, encoding: 'utf8' });
  };
  const failed = { ts: '2026-12-20T08:00:00.000Z', task: 'a/1', status: 'failed', runner: 'claude' };
  const blocked = { ts: '2026-12-21T08:00:00.000Z', status: 'failed', runner: 'claude', setup: true };
  try {
    const out = show([failed, blocked]);
    assert.match(out, /^Donated: 0 submitted, 1 failed, 1 blocked, \$0\.00 API-equivalent quota used\.\n  claude: 0 submitted, 1 failed, 1 blocked, \$0\.00\n/);
    assert.match(out, /2026-12-21T08:00:00  blocked .*\n  2026-12-20T08:00:00  failed +a\/1/);
    assert.doesNotMatch(show([failed]), /blocked/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('lastProblem reports only a latest run that failed and said why', () => {
  const failed = { ts: 't2', task: 'p/a', status: 'failed', error: 'Not logged in', setup: true };
  assert.deepEqual(lastProblem([{ status: 'submitted' }, failed]), { ts: 't2', task: 'p/a', error: 'Not logged in', setup: true });
  assert.equal(lastProblem([failed, { status: 'submitted' }]), null);
  assert.equal(lastProblem([{ status: 'failed' }]), null);
  assert.equal(lastProblem([]), null);
});

test('saveTail keeps a bounded, scrubbed tail and only the newest files', async () => {
  const { saveTail, cleanTail } = await import('../src/history.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tail-'));
  const home = '/opt/people/vol';
  const text = Array.from({ length: 200 }, (_, i) => `\x1b[31mline ${i}\x1b[0m at ${home}/proj and /Users/alice/x\x07\r`).join('\n') + '\n' + 'y'.repeat(9000);
  const file = saveTail(dir, { task: 'demo/a b', text, home });
  const saved = fs.readFileSync(file, 'utf8');
  assert.ok(Buffer.byteLength(saved) <= 4097 && saved.trim().split('\n').length <= 40);
  assert.match(saved, /y{100}/);
  assert.doesNotMatch(saved, /[\x00-\x08\x0b-\x1f\x7f]/);
  assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600');
  assert.equal(cleanTail(`\x1b]0;title\x07ok ${home}/p ${home}x /Users/alice/x /home/bob`, home), 'ok ~/p /opt/people/volx ~/x ~');
  for (let i = 0; i < 12; i++) saveTail(dir, { task: `t${i}`, text: `run ${i}`, home });
  const kept = fs.readdirSync(dir).sort();
  assert.equal(kept.length, 10);
  assert.ok(kept.some((f) => f.endsWith('-t11.txt')));
  assert.equal(saveTail(dir, { text: '  \n\x1b[0m', home }), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('lastProblem points to the saved tail without quoting it, also when no error was given', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tail-'));
  const file = path.join(dir, 'x.txt');
  fs.writeFileSync(file, Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n'));
  const p = lastProblem([{ ts: 't', task: 'p/a', status: 'failed', transcript: file }]);
  assert.deepEqual(p, { ts: 't', task: 'p/a', error: null, setup: false, transcript: file });
  fs.rmSync(dir, { recursive: true, force: true });
  // Rotated away and no error: nothing to report.
  assert.equal(lastProblem([{ ts: 't', task: 'p/a', status: 'failed', transcript: file }]), null);
  assert.deepEqual(lastProblem([{ ts: 't', task: 'p/a', status: 'failed', error: 'e', transcript: file }]), { ts: 't', task: 'p/a', error: 'e', setup: false });
});

test('the runners keep only the end of what the agent said', async () => {
  const claude = await import('../src/runners/claude.mjs');
  const codex = await import('../src/runners/codex.mjs');
  const said = (i) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: `step ${i}` }, { type: 'tool_use', name: 'Edit', input: { secret: 'x' } }] } });
  const stream = [...Array.from({ length: 100 }, (_, i) => said(i)), JSON.stringify({ type: 'result', is_error: true, result: 'gave up' })].join('\n');
  const t = claude.parseStream(stream).transcript;
  assert.equal(t.split('\n').length, 40);
  assert.match(t, /step 99\n→ Edit\ngave up$/);
  assert.doesNotMatch(t, /secret/);
  const cx = [...Array.from({ length: 60 }, (_, i) => JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: `msg ${i}` } })), JSON.stringify({ type: 'turn.failed', error: { message: 'boom' } })].join('\n');
  const ct = codex.parseStream(cx).transcript;
  assert.equal(ct.split('\n').length, 40);
  assert.match(ct, /msg 59\nboom$/);
});

test('the saved tail drops bidi controls and home paths in any case or JSON escaping', async () => {
  const { cleanTail } = await import('../src/history.mjs');
  const out = cleanTail('a\u202eb at /USERS/bob/x and "C:\\\\Users\\\\Bob\\\\repo" and C:\\Users\\Bob\\repo', '/nowhere');
  assert.ok(!/\u202e/.test(out));
  assert.ok(!/bob/i.test(out), out);
});
