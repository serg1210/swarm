import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hostJournal } from '../../../../src/presence.mjs';

test('host reporting requires an opt-in and a real run, and stops at handoff', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-host-'));
  const prev = process.env.SWARM_ACTIVITY_JOURNAL;
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (prev === undefined) delete process.env.SWARM_ACTIVITY_JOURNAL;
    else process.env.SWARM_ACTIVITY_JOURNAL = prev;
  });
  const opts = { repo: 'org/repo', project: 'core', provider: 'Claude', dir };
  delete process.env.SWARM_ACTIVITY_JOURNAL;
  assert.equal(hostJournal(opts), undefined);
  process.env.SWARM_ACTIVITY_JOURNAL = '1';
  assert.equal(hostJournal({ ...opts, dryRun: true }), undefined);
  const journal = hostJournal(opts);
  journal.heartbeat();
  assert.equal(journal.stats().sequence, 0);
  journal.record('reviewing');
  journal.record('handoff');
  journal.heartbeat();
  journal.record('reviewing');
  assert.deepEqual(journal.replay().map(r => r.event.phase), ['reviewing', 'handoff']);
});
