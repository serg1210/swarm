import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { summarizeHistory } from '../../../../src/history.mjs';

const rows = [
  { ts: '2026-12-20T08:00:00.000Z', repo: 'acme--tools', task: 'core/a', status: 'submitted', runner: 'claude', usage: { costUsd: 0.4 } },
  { ts: '2026-12-21T08:00:00.000Z', repo: 'acme--tools', task: 'core/b', status: 'failed', runner: 'claude', usage: { costUsd: 0.1 } },
  { ts: '2026-12-22T08:00:00.000Z', repo: 'acme--tools', status: 'failed', runner: 'claude', error: 'signed out', setup: true },
  { ts: '2026-12-23T08:00:00.000Z', repo: 'acme--tools', task: 'core/c', status: 'failed', runner: 'claude', error: 'Not logged in', setup: true, usage: { costUsd: 0 } },
  { ts: '2026-12-24T08:00:00.000Z', repo: 'acme--tools', task: 'core/d', status: 'failed', runner: 'codex', setup: false, usage: { costUsd: 0.25 } },
  { ts: '2026-12-24T09:00:00.000Z', repo: 'acme--tools', task: 'core/found', status: 'found', runner: 'codex', usage: { costUsd: 0.05 } },
];

test('runs that could not start are counted as blocked, not as failed', () => {
  assert.deepEqual(summarizeHistory(rows), {
    submitted: 1, failed: 2, blocked: 2, costUsd: 0.8,
    byRunner: { claude: { submitted: 1, failed: 1, blocked: 2, costUsd: 0.5 }, codex: { submitted: 0, failed: 1, costUsd: 0.3 } },
  });
  // With no blocked run the summary is what it always was: a delivered check pins that shape.
  assert.deepEqual(summarizeHistory([]), { submitted: 0, failed: 0, costUsd: 0, byRunner: {} });
  // Only `setup: true` on a failed entry means blocked.
  assert.deepEqual(summarizeHistory([{ status: 'submitted', setup: true, runner: 'a' }, { status: 'failed', setup: 'yes', runner: 'a' }]), { submitted: 1, failed: 1, costUsd: 0, byRunner: { a: { submitted: 1, failed: 1, costUsd: 0 } } });
});

test('swarm history shows blocked runs as blocked', () => {
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'bin', 'swarm.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-history-blocked-'));
  try {
    const show = (home, entries, ...args) => {
      fs.mkdirSync(path.join(tmp, home), { recursive: true });
      fs.writeFileSync(path.join(tmp, home, 'history.jsonl'), entries.map((r) => JSON.stringify(r)).join('\n') + '\n');
      const r = spawnSync(process.execPath, [bin, 'history', ...args], { env: { ...process.env, NO_COLOR: '1', SWARM_HOME: path.join(tmp, home) }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const lines = show('mixed', rows).split('\n');
    assert.equal(lines[0], 'Donated: 1 submitted, 2 failed, 2 blocked, $0.80 API-equivalent quota used.');
    assert.ok(lines.includes('  claude: 1 submitted, 1 failed, 2 blocked, $0.50'), lines.join('\n'));
    assert.ok(lines.includes('  codex: 0 submitted, 1 failed, $0.30'), lines.join('\n'));
    const recent = lines.slice(lines.indexOf('Most recent') + 1).filter(Boolean).map((l) => l.trim().split(/\s+/).slice(0, 3));
    assert.deepEqual(recent.map(([ts, status]) => [ts.slice(0, 10), status]), [
      ['2026-12-24', 'found'], ['2026-12-24', 'failed'], ['2026-12-23', 'blocked'], ['2026-12-22', 'blocked'], ['2026-12-21', 'failed'], ['2026-12-20', 'submitted'],
    ]);
    assert.equal(recent[2][2], 'core/c');
    // Nothing blocked: the lines read as they always did.
    const plain = show('plain', rows.filter((r) => !r.setup)).split('\n');
    assert.equal(plain[0], 'Donated: 1 submitted, 2 failed, $0.80 API-equivalent quota used.');
    assert.ok(plain.includes('  claude: 1 submitted, 1 failed, $0.50'), plain.join('\n'));
    assert.equal(JSON.parse(show('mixed', rows, '--json')).blocked, 2);
    assert.equal(Object.hasOwn(JSON.parse(show('plain', rows.filter((r) => !r.setup), '--json')), 'blocked'), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
