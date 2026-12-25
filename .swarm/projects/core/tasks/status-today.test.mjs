import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'bin', 'swarm.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-status-today-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// One request to the real connector over stdio; it answers and exits when its input ends.
// No agent CLI is on this PATH, and the repository does not exist: nothing leaves the machine.
function status(home, rows) {
  fs.mkdirSync(path.join(tmp, home), { recursive: true });
  if (rows) fs.writeFileSync(path.join(tmp, home, 'history.jsonl'), rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n');
  const r = spawnSync(process.execPath, [BIN, 'mcp'], {
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'swarm_status', arguments: {} } }) + '\n',
    env: { PATH: '/usr/bin:/bin', HOME: tmp, SWARM_HOME: path.join(tmp, home), SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1' },
    encoding: 'utf8',
  });
  assert.ok(r.stdout.trim(), `the connector answered nothing: ${r.stderr}`);
  const { result } = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.notEqual(result.isError, true, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test('with no history the status says nothing is on record', () => {
  const out = status('fresh');
  assert.deepEqual([out.today, out.lastRunAt], ['Today: no run on record.', null]);
  assert.ok(Object.hasOwn(out, 'lastRunAt'), 'lastRunAt is present even when it is null');
});

test('the status carries the day\'s line and the time of the last run', () => {
  const now = new Date().toISOString();
  const out = status('worked', [
    { ts: '2026-01-02T03:04:05.000Z', status: 'submitted', runner: 'claude', usage: { costUsd: 9 } },
    { ts: now, status: 'submitted', runner: 'codex', usage: { costUsd: 0.4 } },
    { ts: now, status: 'proposed', runner: 'codex', usage: { costUsd: 0.02 } },
  ]);
  assert.deepEqual([out.today, out.lastRunAt], ['Today: 1 submitted, 1 proposed, $0.42', now]);
});

test('a blocked day names the fix, and an old last run is reported with its time', () => {
  const now = new Date().toISOString();
  const blocked = status('blocked', [{ ts: now, status: 'failed', runner: 'claude', error: 'signed out', setup: true }]);
  assert.equal(blocked.today, 'Today: nothing. The agent could not start: claude is signed out. Fix: claude auth login');
  assert.equal(blocked.lastRunProblem.error, 'signed out'); // what was there before is still there
  // The last line that carries a time counts; lines without one, or unreadable ones, do not.
  const old = status('stopped', [{ ts: '2026-12-16T08:00:00.000Z', status: 'submitted', runner: 'claude' }, { status: 'failed' }, { ts: 'soon', status: 'failed' }, 'not json']);
  assert.deepEqual([old.today, old.lastRunAt], ['Today: no run on record.', '2026-12-16T08:00:00.000Z']);
});
