import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { adoptionKit } from '../../../../src/adopt-kit.mjs';
import { loadProjects } from '../../../../src/project.mjs';
import { lintRepo } from '../../../../src/lint.mjs';

const target = { repo: 'org/items', repositoryId: 42, base: 'a'.repeat(40) };
const candidate = { issue: 7, url: 'https://github.com/org/items/issues/7', author: 'someone', title: 'Reporter input', status: 'draft' };
const preview = { ...target, permission: 'ADMIN', more: false, excluded: { assigned: 0, linked: 0, incomplete: 0, other: 0 },
  checks: [{ name: 'npm', run: 'npm test' }], candidates: [candidate] };
const plan = {
  ...target, issue: 7, title: 'Handle a missing key', goal: 'Return an empty list.',
  outcome: 'Missing keys are safe', paths: ['src/items.js'], acceptance: ['Missing key returns [].'],
  testSource: 'throw new Error("fixture must never run");\n', reviewer: 'review-buddy', reviewHours: 24,
};

test('only the requested draft and its protected test accompany the proposed manifest', t => {
  const kit = adoptionKit(preview, { ...plan, verify: ['unexpected'], status: 'ready' });
  for (const name of ['repo', 'repositoryId', 'base', 'issue']) assert.equal(kit[name], plan[name]);
  assert.ok(Array.isArray(kit.nextSteps) && kit.nextSteps.length);
  const dir = '.swarm/projects/core/';
  const testFile = dir + 'tasks/issue-7.test.mjs';
  assert.deepEqual(Object.keys(kit.files).sort(), [dir + 'project.json', dir + 'tasks/issue-7.md', testFile]);
  assert.equal(kit.files[testFile], plan.testSource);
  assert.doesNotMatch(kit.files[dir + 'tasks/issue-7.md'], /Reporter input|unexpected/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, dir, 'tasks'), { recursive: true });
  for (const [file, text] of Object.entries(kit.files)) fs.writeFileSync(path.join(root, file), text);
  assert.deepEqual(lintRepo(root), []);
  const [project] = loadProjects(root);
  assert.deepEqual(project.paths, plan.paths);
  assert.equal(project.review.quorum, 1);
  assert.ok(!project.review.ownerMayApprove && !project.sandbox?.network);
  assert.deepEqual(project.verify.map(s => s.run), ['npm test']);
  const [task] = project.tasks;
  assert.equal(task.status, 'draft');
  assert.equal(task.reviewer, plan.reviewer);
  assert.equal(task.reviewHours, 24);
  assert.deepEqual(task.verify.map(s => s.run), ['node --test ' + testFile]);
});

test('the exact owner, repository, base, checks and eligible issue are required', () => {
  for (const patch of [{ permission: 'WRITE' }, { repo: 'elsewhere/items' }, { repositoryId: 100 },
    { base: 'b'.repeat(40) }, { candidates: [] }, { checks: [{ name: 'npm', run: 'npm install' }] },
    { candidates: [{ ...candidate, url: 'https://github.com/org/other/issues/7' }] }]) {
    assert.throws(() => adoptionKit({ ...preview, ...patch }, plan));
  }
  for (const patch of [{ issue: 9 }, { reviewer: '@me' }, { reviewHours: '24' }, { paths: ['**'] }]) {
    assert.throws(() => adoptionKit(preview, { ...plan, ...patch }));
  }
});
