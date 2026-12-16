import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReceipt } from '../../../../src/receipt.mjs';
import { fingerprint, verifyDoc } from '../../../../src/identity.mjs';

// Use an ephemeral key pair without touching a worker's identity on disk.
const keys = await globalThis.crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const encode = async (format, key) =>
  Buffer.from(await globalThis.crypto.subtle.exportKey(format, key)).toString('base64');
const publicKey = await encode('spki', keys.publicKey);
const identity = {
  id: fingerprint(publicKey), handle: 'fixture', publicKey,
  privateKey: await encode('pkcs8', keys.privateKey),
};
const input = {
  identity, project: { id: 'core' }, task: { id: 'example' },
  base: 'a'.repeat(40), work: 'b'.repeat(40), tree: 'c'.repeat(40),
  diff: { sha256: 'd'.repeat(64), files: ['src/example.mjs'], lines: 1 },
  agent: { runner: 'codex', model: 'fixture' }, attempts: 1, sandbox: 'none',
  verify: { results: [{ name: 'unit', run: 'node --test', exit: 0, ms: 1, outputSha256: 'e'.repeat(64) }] },
};

function checkUsage(fields, expected) {
  const receipt = JSON.parse(JSON.stringify(buildReceipt({ ...input, ...fields })));
  assert.deepEqual(receipt.usage, expected);
  assert.equal(verifyDoc(receipt).ok, true);
  receipt.usage.inputTokens = 999;
  assert.equal(verifyDoc(receipt).ok, false);
}

test('unmetered work has an empty signed usage object', () => {
  checkUsage({ usage: null }, {});
  checkUsage({}, {});
});

test('measured usage survives signing and serialization intact', () => {
  const usage = { inputTokens: 17, outputTokens: 0, costUsd: 0.005 };
  checkUsage({ usage: { ...usage } }, usage);
});

test('reject non-object usage before returning a receipt', () => {
  for (const usage of [[], 'unknown', false, 0]) {
    assert.throws(() => buildReceipt({ ...input, usage }));
  }
});
