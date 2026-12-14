import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../src/lint.mjs';

function targetProblems(target) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-target-'));
  const dir = path.join(root, '.swarm', 'projects', 'p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  const milestone = { id: 'v1', title: 'V1', benefit: 'Users get A.', tasks: ['a'], target };
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'P', verify: [{ name: 't', run: 'true' }], milestones: [milestone] }));
  fs.writeFileSync(path.join(dir, 'tasks', 'a.md'), '---\ntitle: Do A\n---\n## Goal\n\nDo A.\n');
  try { return lintRepo(root).filter((p) => p.problem.includes('target')); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

test('lint reports milestone targets that are not real ISO dates', () => {
  for (const bad of ['2026-02-30', '2026-13-01', '12/31', '1', 'soon', 20261231, '']) {
    const problems = targetProblems(bad);
    assert.equal(problems.length, 1, `target ${JSON.stringify(bad)} should be reported`);
    assert.match(problems[0].problem, /target must be a date such as 2026-12-31$/);
  }
});

test('lint accepts real milestone target dates and a missing target', () => {
  for (const ok of ['2026-12-31', '2028-02-29', '2026-12-31T18:00:00Z', '2026-12-31T18:00+02:00', undefined]) {
    assert.deepEqual(targetProblems(ok), [], `target ${ok}`);
  }
});
