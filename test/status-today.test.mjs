import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { agentNames, getRunner } from '../src/runners/index.mjs';

const BIN = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-status-day-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// The real connector over stdio, with no agent CLI on the PATH and a repository that does not exist.
function status(text) {
  const home = fs.mkdtempSync(path.join(tmp, 'home-'));
  if (text !== undefined) fs.writeFileSync(path.join(home, 'history.jsonl'), text);
  const r = spawnSync(process.execPath, [BIN, 'mcp'], {
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'swarm_status', arguments: {} } }) + '\n',
    env: { PATH: '/usr/bin:/bin', HOME: tmp, SWARM_HOME: home, SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1' },
    encoding: 'utf8',
  });
  assert.ok(r.stdout.trim(), `the connector answered nothing: ${r.stderr}`);
  return JSON.parse(JSON.parse(r.stdout.trim().split('\n').at(-1)).result.content[0].text);
}
const lines = (...rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

test('an empty or missing history still gives both fields', () => {
  for (const out of [status(), status('')]) {
    assert.equal(out.today, 'Today: no run on record.');
    assert.equal(out.lastRunAt, null);
    assert.equal(Object.hasOwn(out, 'lastRunProblem'), false);
  }
});

test('a signed-out runner is named with its own sign-in command', () => {
  const ts = new Date().toISOString();
  for (const name of agentNames.filter((n) => getRunner(n).loginCommand)) {
    const out = status(lines({ ts, status: 'failed', runner: name, error: 'signed out', setup: true }));
    assert.ok(out.today.endsWith(`Fix: ${getRunner(name).loginCommand}`), out.today);
    assert.equal(out.lastRunAt, ts);
  }
});

test('lastRunAt is the last readable time as the file has it, whatever that run did', () => {
  const ts = '2026-01-02T03:04:05+02:00';
  const out = status(lines({ ts: '2026-01-01T00:00:00.000Z', status: 'submitted' }, { ts, status: 'held' }, { ts: 'soon', status: 'failed' }));
  assert.equal(out.lastRunAt, ts);
  assert.equal(out.today, 'Today: no run on record.');
});
