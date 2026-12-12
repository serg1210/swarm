import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exportIdentity, fingerprint, signDoc } from '../../../../src/identity.mjs';

function worker() {
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  return { id: fingerprint(publicKey), publicKey, privateKey, handle: 'same-handle' };
}

test('only merged work by this key unlocks a personal note in plain text', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-return-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  const bin = fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url));
  const ledger = (key, ...args) => execFileSync(process.execPath, [bin, 'ledger', '--cwd', dir, ...args], {
    encoding: 'utf8', timeout: 15000,
    env: { PATH: process.env.PATH, HOME: home, NO_COLOR: '1', SWARM_HOME: home,
      SWARM_NO_AUTO_UPDATE: '1', SWARM_IDENTITY: key ? exportIdentity(key) : '' },
  });
  const mine = worker(), other = worker();
  const add = (key, task, minute, kind = 'receipt', tamper = false) => {
    const ts = new Date(Date.UTC(2026, 1, 1, 0, minute)).toISOString();
    const row = signDoc({ v: 1, kind, project: 'demo', task, ts }, key);
    if (tamper) row.ts = '2026-02-02T00:00:00Z';
    const folder = path.join(dir, '.swarm/receipts/demo', task);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, key.id + '.json'), JSON.stringify(row));
  };
  const offers = /swarm first|swarm schedule/;
  add(mine, 'pending', 5, 'review');
  add(mine, 'forged', 6, 'receipt', true);
  add(mine, 'bad;ref', 7);
  for (let n = 10; n < 32; n++) add(other, 'other-' + n, n);
  assert.doesNotMatch(ledger(mine), offers);
  add(mine, 'older', 1);
  add(mine, 'newer', 2);
  assert.doesNotMatch(ledger(null), offers);
  assert.doesNotMatch(ledger(mine, '--since', '2026-02-01T00:03:00Z'), offers);
  assert.doesNotMatch(ledger(mine, '--markdown'), offers);
  const json = ledger(mine, '--json');
  assert.doesNotMatch(json, offers);
  assert.equal(JSON.parse(json).recent.length, 20);
  const out = path.join(dir, 'export.json');
  assert.doesNotMatch(ledger(mine, '--out', out), offers);
  const exported = fs.readFileSync(out, 'utf8');
  assert.doesNotMatch(exported, offers);
  assert.deepEqual(JSON.parse(exported).totals, JSON.parse(json).totals);
  const text = ledger(mine);
  assert.match(text, /demo\/newer/);
  assert.doesNotMatch(text, /demo\/(older|pending|forged|bad;ref|other-)/);
  assert.match(text, /swarm first/);
  assert.match(text, /swarm schedule/);
  assert.doesNotMatch(text, /--start|swarm (run|boost)/);
  assert.match(ledger(mine, '--until', '2026-02-01T00:02:00Z'), /demo\/older/);
  assert.deepEqual(fs.readdirSync(home), []);
});
