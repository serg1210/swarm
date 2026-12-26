// What `swarm ledger`, `swarm stats` and `swarm badge` count, from receipt files in a checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { fingerprint, signDoc } from '../../../../src/identity.mjs';
import { readLedger } from '../../../../src/receipt.mjs';

const bin = path.resolve(import.meta.dirname, '../../../../bin/swarm.mjs');

function identity(handle) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { handle, publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
}
const ann = identity('ann');
const ben = identity('ben');

function checkout(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-place-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  for (const project of ['core', 'docs']) {
    put(`.swarm/projects/${project}/project.json`, JSON.stringify({ name: project, verify: [{ name: 't', run: 'true' }] }));
    for (const task of ['one', 'two', 'three']) put(`.swarm/projects/${project}/tasks/${task}.md`, `---\ntitle: ${task}\npaths: ["src/${task}.mjs"]\n---\nDo it.\n`);
  }
  const swarm = (...args) => {
    const env = { ...process.env, SWARM_HOME: path.join(root, 'home'), SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1' };
    delete env.SWARM_IDENTITY;
    const r = spawnSync(process.execPath, [bin, ...args, '--cwd', root], { cwd: root, encoding: 'utf8', timeout: 30_000, env });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  return {
    root,
    /** A worker's receipt in the place Swarm writes it. Returns its text, for making copies. */
    merge(who, project, task, ts = '2026-12-01T00:00:00.000Z') {
      const doc = signDoc({ v: 1, kind: 'receipt', project, task, base: 'a'.repeat(40), work: 'b'.repeat(40), tree: 'c'.repeat(40), agent: { runner: 'claude', model: 'm' },
        usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.5 }, linesChanged: 7, verify: [], ts }, who);
      const text = JSON.stringify(doc, null, 2) + '\n';
      put(`.swarm/receipts/${project}/${task}/${who.id}.json`, text);
      return text;
    },
    put,
    counts() {
      const { totals, workers } = JSON.parse(swarm('ledger', '--json'));
      const stats = JSON.parse(swarm('stats', '--json')).totals;
      assert.deepEqual([stats.tasks, stats.workers, stats.costUsd], [totals.tasks, totals.workers, totals.costUsd], 'ledger and stats agree');
      return { tasks: totals.tasks, cost: totals.costUsd, invalid: totals.invalidReceipts, lines: Object.fromEntries(workers.map((w) => [w.handle, w.linesChanged])) };
    },
    badge: () => swarm('badge'),
  };
}

test('each receipt in its own place counts once', (t) => {
  const c = checkout(t);
  assert.deepEqual(c.counts(), { tasks: 0, cost: 0, invalid: 0, lines: {} });
  c.merge(ann, 'core', 'one');
  assert.deepEqual(c.counts(), { tasks: 1, cost: 0.5, invalid: 0, lines: { ann: 7 } });
  c.merge(ann, 'core', 'two');
  c.merge(ben, 'core', 'one'); // a project may accept one task from two workers
  c.merge(ann, 'docs', 'one'); // another project's task of the same name
  assert.deepEqual(c.counts(), { tasks: 4, cost: 2, invalid: 0, lines: { ann: 21, ben: 7 } });
});

test('a copy of a signed receipt earns nothing, wherever it is put', (t) => {
  const c = checkout(t);
  const text = c.merge(ann, 'core', 'one');
  const badge = c.badge();
  const places = [
    'core/one/copy.json', // another name
    `core/one/${ben.id}.json`, // another worker's name
    `core/two/${ann.id}.json`, // another task
    `docs/one/${ann.id}.json`, // another project
    `core/one/more/${ann.id}.json`, // deeper
    `${ann.id}.json`, // no task at all
  ];
  places.forEach((place, i) => {
    c.put(`.swarm/receipts/${place}`, text);
    assert.deepEqual(c.counts(), { tasks: 1, cost: 0.5, invalid: i + 1, lines: { ann: 7 } }, place);
  });
  assert.equal(c.badge(), badge);
  // Without the original, the copies still earn nothing.
  fs.rmSync(path.join(c.root, '.swarm/receipts/core/one', `${ann.id}.json`));
  assert.deepEqual(c.counts(), { tasks: 0, cost: 0, invalid: places.length, lines: {} });
});

test('an altered receipt is still left out, and so is one that is not a receipt at all', (t) => {
  const c = checkout(t);
  c.merge(ann, 'core', 'one');
  const doc = JSON.parse(c.merge(ben, 'core', 'two'));
  c.put(`.swarm/receipts/core/two/${ben.id}.json`, JSON.stringify({ ...doc, linesChanged: 900 }));
  c.put('.swarm/receipts/core/three/empty.json', '{}');
  c.put('.swarm/receipts/core/three/broken.json', '{');
  const { tasks, invalid, lines } = c.counts();
  assert.deepEqual({ tasks, invalid, lines }, { tasks: 1, invalid: 2, lines: { ann: 7 } });
});

test('a copy stays in the list, marked invalid, and entries keep their order and fields', (t) => {
  const c = checkout(t);
  c.merge(ben, 'docs', 'two', '2026-12-03T00:00:00.000Z');
  const text = c.merge(ann, 'core', 'one', '2026-12-02T00:00:00.000Z');
  c.put('.swarm/receipts/core/one/copy.json', text);
  const entries = readLedger(c.root);
  assert.deepEqual(entries.map((e) => e.ts.slice(8, 10)), ['02', '02', '03'], 'oldest first');
  assert.deepEqual(entries.map((e) => e.valid).slice(0, 2).sort(), [false, true]);
  assert.equal(entries[2].valid, true);
  for (const { valid, ...fields } of entries.slice(0, 2)) assert.deepEqual(fields, JSON.parse(text));
});
