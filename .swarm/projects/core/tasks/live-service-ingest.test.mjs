import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openActivityJournal } from '../../../../src/activity-journal.mjs';
import { openActivityStore } from '../../../../src/activity-ingest.mjs';

test('acknowledged starts survive restart and a lost response without double counting', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'swarm-pilot-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const scope = { repo: 'serg1210/swarm', project: 'core' };
  const journal = openActivityJournal({ ...scope, authorized: true, dir, provider: 'Codex' });
  const event = journal.record('coding');
  const grant = { ...scope, who: 'ada', sessionId: event.sessionId, expiresAt: Date.now() + 30_000 };
  const options = { enabled: true, file: join(dir, 'events.json'), verify: key => key === 'local' ? grant : null };
  const store = openActivityStore(options);
  assert.ok((await store.accept(event, 'revoked')).status >= 400);
  assert.ok((await store.accept({ ...event, login: 'someone' }, 'local')).status >= 400);
  assert.equal((await store.accept(event, 'local')).status, 201);
  const restarted = openActivityStore(options);
  assert.equal((await restarted.accept(event, 'local')).status, 200);
  assert.deepEqual(restarted.snapshot().events.map(e => [e.who, e.id, e.cursor]), [['ada', event.id, 1]]);
});
