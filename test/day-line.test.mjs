import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as history from '../src/history.mjs';
import { parseArgs } from '../src/cli.mjs';

const now = new Date('2026-12-25T12:00:00Z');
const entry = (hoursAgo, status, costUsd, extra = {}) => ({ ts: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(), repo: 'o/r', task: 'core/a', status, runner: 'claude', usage: { costUsd }, ...extra });
const line = (entries, fixes) => history.dayLine(entries, { now, fixes });

test('the day line counts only the last 24 hours, including now and not the far end', () => {
  assert.equal(line([entry(24, 'submitted', 1), entry(23.99, 'proposed', 0.4), entry(0, 'found', 0.02), entry(-0.01, 'submitted', 1)]), 'Today: 2 proposed, $0.42');
  assert.equal(line([entry(24, 'submitted', 1), { status: 'submitted' }]), 'Today: no run on record.');
  assert.equal(history.dayLine([]), 'Today: no run on record.');
});

test('the day line costs what swarm history says for the same runs', () => {
  // Held work submitted later is in the history twice and is paid for once.
  const entries = [entry(3, 'held', 2), entry(2, 'failed', 0.5, { task: 'core/b' }), entry(1, 'submitted', 2)];
  assert.equal(history.summarizeHistory(entries).costUsd, 2.5);
  assert.equal(line(entries), 'Today: 1 submitted, 1 failed, $2.50');
  assert.equal(line([entry(3, 'held', 2)]), 'Today: nothing submitted, 0 failed, $2.00');
});

test('the day line gives the reason only when the last run could not start and nothing was produced', () => {
  const blocked = entry(2, 'failed', 0, { setup: true, runner: 'codex', error: 'Not logged in' });
  const fixes = { claude: 'claude auth login', codex: 'codex login' };
  assert.equal(line([entry(3, 'failed', 0.3), blocked], fixes), 'Today: nothing. The agent could not start: codex is signed out. Fix: codex login');
  assert.equal(line([blocked, entry(1, 'failed', 0.3)], fixes), 'Today: nothing submitted, 1 failed, $0.30');
  assert.equal(line([entry(3, 'proposed', 0.3), blocked], fixes), 'Today: 1 proposed, $0.30');
});

test('swarm history --today takes no value, prints one line and is in the help', () => {
  assert.deepEqual(parseArgs(['history', '--today', '--json']), { _: ['history'], today: true, json: true });
  const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
  // A home that does not exist has no history, and reading it creates nothing.
  const env = { ...process.env, NO_COLOR: '1', SWARM_HOME: fileURLToPath(new URL('./no-such-home', import.meta.url)) };
  const swarm = (...args) => spawnSync(process.execPath, [bin, ...args], { env, encoding: 'utf8' }).stdout;
  assert.equal(swarm('history', '--today'), 'Today: no run on record.\n');
  assert.match(swarm('help'), /swarm history [^\n]*--today/);
});
