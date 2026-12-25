import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as history from '../../../../src/history.mjs';

const NOW = new Date('2026-12-25T12:00:00Z');
const at = (hoursAgo) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
const entry = (hoursAgo, status, costUsd, extra = {}) => ({ ts: at(hoursAgo), status, runner: 'claude', ...(costUsd === undefined ? {} : { usage: { costUsd } }), ...extra });
const line = (entries, opts = {}) => {
  assert.equal(typeof history.dayLine, 'function', 'src/history.mjs exports dayLine');
  return history.dayLine(entries, { now: NOW, ...opts });
};
const fixes = { claude: 'claude auth login' };

test('work of the last 24 hours is counted, with what it cost', () => {
  const entries = [
    entry(30, 'submitted', 5),
    entry(24, 'submitted', 5), // exactly 24 hours ago is outside
    entry(23, 'failed', 0.1),
    entry(20, 'submitted', 0.2),
    entry(10, 'proposed', 0.05),
    entry(9, 'found', 0.05),
    entry(1, 'failed', 0, { setup: true, error: 'signed out' }),
    entry(0, 'held', 0.02, { repo: 'acme--tools', task: 'core/held' }),
    entry(-1, 'submitted', 9), // later than now
    { ts: 'not a date', status: 'submitted', usage: { costUsd: 9 } },
    { status: 'submitted', usage: { costUsd: 9 } },
    entry(2, 'submitted', NaN),
    entry(2, 'submitted'),
  ];
  assert.equal(line(entries), 'Today: 3 submitted, 2 proposed, 1 failed, $0.42');
  assert.equal(line([entry(3, 'submitted', 1.25), entry(2, 'submitted', 1)]), 'Today: 2 submitted, $2.25');
  assert.equal(line([entry(3, 'found', 0)]), 'Today: 1 proposed, $0.00');
});

test('a day with nothing on record says so', () => {
  assert.equal(line([]), 'Today: no run on record.');
  assert.equal(line([entry(25, 'submitted', 1), entry(-0.01, 'submitted', 1)]), 'Today: no run on record.');
});

test('a day that produced nothing says why', () => {
  const signedOut = entry(1, 'failed', undefined, { setup: true, error: 'signed out' });
  assert.equal(line([entry(5, 'failed', 0.3), signedOut], { fixes }), 'Today: nothing. The agent could not start: claude is signed out. Fix: claude auth login');
  // No sign-in command known for that runner: the reason without one.
  assert.equal(line([signedOut]), 'Today: nothing. The agent could not start: claude is signed out.');
  assert.equal(line([entry(1, 'failed', 0, { setup: true, error: 'spawn agent ENOENT' })], { fixes }), 'Today: nothing. The agent could not start: spawn agent ENOENT.');
  assert.equal(line([entry(1, 'failed', 0, { setup: true })], { fixes }), 'Today: nothing. The agent could not start.');
  // The reason is the last run's: a later run that started is the day's news.
  assert.equal(line([signedOut, entry(0.5, 'failed', 0.31)], { fixes }), 'Today: nothing submitted, 1 failed, $0.31');
  assert.equal(line([entry(3, 'failed', 0.2), entry(2, 'failed', 0.11)]), 'Today: nothing submitted, 2 failed, $0.31');
  // Once something was produced, a blocked run does not hide it.
  assert.equal(line([entry(3, 'submitted', 0.2), signedOut], { fixes }), 'Today: 1 submitted, $0.20');
});

test('swarm history --today prints the line and nothing else', () => {
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'bin', 'swarm.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-day-line-'));
  try {
    const today = (home, rows) => {
      fs.mkdirSync(path.join(tmp, home), { recursive: true });
      if (rows) fs.writeFileSync(path.join(tmp, home, 'history.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
      const r = spawnSync(process.execPath, [bin, 'history', '--today'], { env: { ...process.env, NO_COLOR: '1', SWARM_HOME: path.join(tmp, home) }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    assert.equal(today('empty'), 'Today: no run on record.\n');
    const now = new Date().toISOString();
    assert.equal(today('blocked', [{ ts: now, status: 'failed', runner: 'claude', error: 'signed out', setup: true }]), 'Today: nothing. The agent could not start: claude is signed out. Fix: claude auth login\n');
    assert.equal(today('worked', [{ ts: now, status: 'submitted', runner: 'codex', usage: { costUsd: 0.4 } }, { ts: now, status: 'proposed', runner: 'codex', usage: { costUsd: 0.02 } }]), 'Today: 1 submitted, 1 proposed, $0.42\n');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
