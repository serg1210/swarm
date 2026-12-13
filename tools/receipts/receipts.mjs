// Schema conformance only. Swarm's trusted verifier checks signatures, commits and policy.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const ajv = new Ajv2020({ strict: true, ownProperties: true });
addFormats(ajv, ['date-time']);
const schema = JSON.parse(readFileSync(new URL('../../docs/receipt.schema.json', import.meta.url), 'utf8'));
const validate = ajv.compile(schema);

export function checkReceipts(root) {
  let count = 0;
  const ledger = join(root, '.swarm', 'receipts');
  const label = file => JSON.stringify(relative(root, file));
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isSymbolicLink()) throw new Error(label(file) + ' is a symlink');
      if (entry.isDirectory()) {
        visit(file);
        continue;
      }
      if (!entry.name.endsWith('.json')) continue;
      if (!entry.isFile()) throw new Error(label(file) + ' must be a regular file');
      const text = readFileSync(file, 'utf8');
      let receipt;
      try {
        receipt = JSON.parse(text);
      } catch {
        throw new Error(label(file) + ' contains invalid JSON');
      }
      if (!validate(receipt)) {
        const { instancePath, message } = validate.errors[0];
        throw new Error(label(file) + ' #' + instancePath + ' ' + message);
      }
      count++;
    }
  }
  for (const dir of [join(root, '.swarm'), ledger]) {
    if (!lstatSync(dir).isDirectory()) throw new Error(label(dir) + ' must be a directory, not a symlink');
  }
  visit(ledger);
  if (!count) throw new Error('No JSON receipts found in .swarm/receipts');
  return count;
}
