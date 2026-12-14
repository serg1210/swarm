import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';

function targetProblems(target) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-target-'));
  const dir = path.join(root, '.swarm', 'projects', 'p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  const milestone = { id: 'v1', title: 'V1', benefit: 'Users get A.', tasks: ['a'], target };
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'P', verify: [{ name: 't', run: 'true' }], milestones: [milestone] }));
  fs.writeFileSync(path.join(dir, 'tasks', 'a.md'), '---\ntitle: Do A\n---\n## Goal\n\nDo A.\n');
  try { return lintRepo(root).filter((p) => p.problem.includes('target')); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

test('impossible or non-ISO targets are reported', () => {
  for (const bad of ['2026-02-30', '12/31', '1']) assert.equal(targetProblems(bad).length, 1, `target ${bad} should be reported`);
});

test('real dates are still accepted', () => {
  for (const ok of ['2026-12-31', '2026-12-31T18:00:00Z', undefined]) assert.deepEqual(targetProblems(ok), [], `target ${ok}`);
});
