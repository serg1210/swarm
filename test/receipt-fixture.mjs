// A signed receipt stored at its own path: what a finished task looks like in a checkout.
import fs from 'node:fs';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { fingerprint, signDoc } from '../src/identity.mjs';
import { receiptPath } from '../src/project.mjs';

export function worker(handle = 'test') {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { id: fingerprint(pub), handle, publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
}

export const signedReceipt = (identity, project, task, fields = {}) =>
  signDoc({ v: 1, kind: 'receipt', project, task, verify: [], ts: '2026-12-16T10:00:00.000Z', ...fields }, identity);

/** Writes `receipt` to `file` under `root` (by default its own path) and returns that path. */
export function storeReceipt(root, receipt, file = receiptPath(receipt.project, receipt.task, receipt.signer.id)) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), JSON.stringify(receipt));
  return file;
}

export const finish = (root, project, task) => storeReceipt(root, signedReceipt(worker(), project, task));
