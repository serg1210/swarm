import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkReceipts } from './receipts.mjs';

function receipt() {
  const sha = 'a'.repeat(40), digest = 'b'.repeat(64);
  return {
    v: 1, kind: 'receipt', project: 'core', task: 'fixture',
    base: sha, work: sha, tree: sha, diffSha256: digest,
    agent: { runner: 'mock' }, usage: { inputTokens: 10, outputTokens: 2 },
    verify: [{ name: 'smoke', run: 'test', exit: 0, ms: 1, outputSha256: digest }],
    report: {
      v: 1, runner: 'mock', model: 'mock', modelSource: 'cli', tools: {},
      loaded: { skills: 0, plugins: 0, mcpServers: 0 }, promptSha256: digest, approach: null,
    },
    ts: '2026-12-13T02:14:00Z', signer: { id: 'a', handle: 'worker', publicKey: 'demo' }, sig: 'demo',
  };
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'swarm-schema-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, '.swarm', 'receipts', 'core', 'fixture');
  mkdirSync(dir, { recursive: true });
  return { root, dir, file: join(dir, 'a.json') };
}

test('checks every current and legacy receipt', t => {
  const { root, dir, file } = fixture(t);
  const data = receipt();
  writeFileSync(file, JSON.stringify(data));
  delete data.report;
  writeFileSync(join(dir, 'b.json'), JSON.stringify(data));
  assert.equal(checkReceipts(root), 2);
});

for (const [what, mutate, pointer] of [
  ['bad hash', r => r.diffSha256 = 'ABC', '#/diffSha256'],
  ['negative tokens', r => r.usage.inputTokens = -1, '#/usage/inputTokens'],
  ['invalid date', r => r.ts = '2026-02-31T10:00:00Z', '#/ts'],
  ['malformed check', r => delete r.verify[0].exit, '#/verify/0'],
  ['missing signer', r => delete r.signer, "must have required property 'signer'"],
]) {
  test('rejects ' + what + ' and identifies its location', t => {
    const { root, file } = fixture(t);
    const data = receipt();
    mutate(data);
    writeFileSync(file, JSON.stringify(data));
    assert.throws(() => checkReceipts(root), e => e.message.includes('a.json') && e.message.includes(pointer));
  });
}

test('fails on empty and malformed corpora', t => {
  const { root, file } = fixture(t);
  assert.throws(() => checkReceipts(root), /No JSON receipts/);
  writeFileSync(file, '{');
  assert.throws(() => checkReceipts(root), /a\.json.*invalid JSON/);
});

test('does not follow symlinks', t => {
  const { root, file, dir } = fixture(t);
  writeFileSync(file, JSON.stringify(receipt()));
  symlinkSync(dir, join(dir, 'loop'), 'junction');
  assert.throws(() => checkReceipts(root), /symlink/);
});
