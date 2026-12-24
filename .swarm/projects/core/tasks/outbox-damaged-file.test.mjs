import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// SWARM_HOME is read when util.mjs loads, so set it before importing the outbox.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-outbox-'));
process.env.SWARM_HOME = home;
const { held } = await import('../../../../src/outbox.mjs');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('a damaged file is skipped and the readable entries are kept', () => {
  const dir = path.join(home, 'outbox');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'good.json'), JSON.stringify({ id: 'good', taskRef: 'core/a' }));
  fs.writeFileSync(path.join(dir, 'broken.json'), '{"id":');
  let entries;
  assert.doesNotThrow(() => { entries = held(); });
  assert.deepEqual(entries.map((e) => e.id), ['good']);
  assert.ok(fs.existsSync(path.join(dir, 'broken.json')), 'the damaged file stays on disk');
});
