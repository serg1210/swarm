// Real integration smoke. A missing CLI or uncompressed fallback must fail.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git } from '../../src/verify.mjs';
import { taskContext } from '../../src/context.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-repomix-smoke-'));
try {
  assert.ok(process.argv[2], 'Pass an absolute path to repomix/bin/repomix.cjs');
  fs.writeFileSync(path.join(dir, 'math.ts'), [
    'export function doubleValue(value: number): number {',
    '  const implementationDetail = value * 2;',
    '  return implementationDetail;',
    '}',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'private.ts'), 'export function excludedSymbol() {}');
  await git(dir, ['init', '-q']);
  await git(dir, ['add', '.']);
  const base = (await git(dir, ['write-tree'])).trim();
  const project = { paths: ['**'], protect: ['private.ts'] };
  const result = await taskContext({ dir, base, project, task: { size: 'M', paths: ['**'] } }, process.argv[2]);
  assert.match(result, /doubleValue/);
  assert.doesNotMatch(result, /implementationDetail|excludedSymbol/);
  console.log('Repomix compressed the selected source and excluded protected content.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
