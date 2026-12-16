import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('a conflicting PR parks signed work across outbox flushes without reopening the remote', async (t) => {
  const home = mkdtempSync(path.join(tmpdir(), 'swarm-overlap-'));
  const old = process.env.SWARM_HOME;
  process.env.SWARM_HOME = home;
  t.after(() => {
    if (old === undefined) delete process.env.SWARM_HOME;
    else process.env.SWARM_HOME = old;
    rmSync(home, { recursive: true, force: true });
  });
  const { hold, held, flushOutbox } = await import('../src/outbox.mjs');
  const workDir = mkdtempSync(path.join(home, 'work-'));
  const error = Object.assign(new Error('Reconcile #363'), { code: 'SWARM_DIRECT_OVERLAP' });
  hold({ taskRef: 'core/issue-340', workDir, error, receipt: { work: 'original' } });
  for (const days of [0, 8]) {
    const out = await flushOutbox({ now: Date.now() + days * 86400000 });
    assert.deepEqual(out, { submitted: [], waiting: 1, dropped: 0 });
    const [entry] = held();
    assert.equal(entry.reconcile, true);
    assert.equal(entry.tries, 0);
    assert.equal(entry.receipt.work, 'original');
    assert.ok(existsSync(workDir));
  }
});
