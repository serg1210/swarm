import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// SWARM_HOME is read when util.mjs loads, so set it before importing the outbox.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-outbox-damaged-'));
process.env.SWARM_HOME = home;
const { hold, held, flushOutbox } = await import('../src/outbox.mjs');
const dir = path.join(home, 'outbox');
test.beforeEach(() => fs.rmSync(dir, { recursive: true, force: true }));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const keep = (taskRef) => hold({ repoSpec: 'fixture', taskRef, workDir: home, branch: 'fixture', error: new Error('offline') });

test('a missing outbox has no entries and is not created', () => {
  assert.deepEqual(held(), []);
  assert.equal(fs.existsSync(dir), false);
});

test('damaged files are skipped wherever they sort, and stay on disk unchanged', () => {
  const entries = [keep('core/one'), keep('core/two')];
  const cutOff = fs.readFileSync(path.join(dir, `${entries[0].id}.json`), 'utf8').slice(0, 40);
  const damaged = { 'a.json': '', 'core-p.json': cutOff, 'z.json': 'not json' };
  for (const [name, text] of Object.entries(damaged)) fs.writeFileSync(path.join(dir, name), text);

  assert.deepEqual(held().map((e) => e.taskRef).sort(), ['core/one', 'core/two']);
  for (const [name, text] of Object.entries(damaged)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text);
});

test('only .json files are read', () => {
  keep('core/one');
  fs.writeFileSync(path.join(dir, 'other.json.tmp'), JSON.stringify({ taskRef: 'core/tmp' }));
  assert.deepEqual(held().map((e) => e.taskRef), ['core/one']);
});

test('a damaged file does not stop the next submit run', async () => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'broken.json'), '{"id":');
  assert.deepEqual(await flushOutbox({ identity: { id: 'fixture' } }), { submitted: [], waiting: 0, dropped: 0 });
  assert.ok(fs.existsSync(path.join(dir, 'broken.json')));
});
