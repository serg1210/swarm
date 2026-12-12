import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reviewTarget, loadProject } from '../src/project.mjs';
import { projectSummaries } from '../src/cli.mjs';
import { firstPreview, renderFirst } from '../src/first.mjs';
import { lintRepo } from '../src/lint.mjs';
import { readiness } from '../src/readiness.mjs';

const target = { reviewer: 'A-2-x', reviewHours: 48 };

test('only explicit, complete task fields can advertise a review target', () => {
  assert.deepEqual(reviewTarget({ ...target, other: 'ignored' }), target);
  assert.deepEqual(reviewTarget({ reviewer: '0', reviewHours: 24 }), { reviewer: '0', reviewHours: 24 });
  assert.equal(reviewTarget(Object.create(target)), null);
  assert.equal(reviewTarget(Object.assign(Object.create(target), { reviewer: 'Jo' })), null);
  for (const reviewer of ['@Jo', 'a_b', 'abc\n', 'á', 'a--b', 'a-', 'x'.repeat(40), null, 5]) {
    assert.equal(reviewTarget({ ...target, reviewer }), null);
  }
  for (const reviewHours of ['24', 0, 1.5, null, true, undefined]) {
    assert.equal(reviewTarget({ ...target, reviewHours }), null);
  }
});

test('the preview keeps the selected task and start command when a target changes or is withdrawn', () => {
  const preview = data => firstPreview([{
    repo: 'team/project', github: true, base: 'a'.repeat(40), state: 'open',
    project: { verify: [{ name: 'unit' }], ...target },
    task: { ref: 'core/fix', title: 'Fix', paths: ['src/fix.js'], verify: [], ...data },
  }]);
  const legacy = preview({});
  const agreed = preview(target);
  assert.deepEqual(agreed, { ...legacy, ...target });
  assert.match(renderFirst(agreed), /Response target.*@A-2-x.*48 hours.*PR/);
  assert.doesNotMatch(renderFirst(legacy), /Response target/);
  assert.deepEqual(preview({ reviewer: target.reviewer }), legacy);
  assert.equal(renderFirst({ ...agreed, reviewHours: -1 }), renderFirst(legacy));
});

test('lint catches missing fields and readiness still needs independent reviewers', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-target-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/core');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({
    verify: [{ name: 'test', run: 'true' }], paths: ['src/app.js'], review: { quorum: 2 },
  }));
  const write = (id, fields) => fs.writeFileSync(path.join(dir, 'tasks', id + '.md'),
    ['---', 'title: Fix', 'size: S', ...fields, '---', 'Repair it.'].join('\n'));
  for (const id of ['a', 'b', 'c']) write(id, ['reviewer: "A-2-x"', 'reviewHours: 48']);
  assert.equal(readiness(root, 'core', '1').localPass, false);
  assert.equal(readiness(root, 'core', '2').localPass, true);
  const [task] = loadProject(root, 'core').tasks;
  assert.deepEqual(reviewTarget(task), target);
  const claims = new Map([[task.ref, [{ submitted: true }]]]);
  const [siteTask] = projectSummaries(root, [], { claims })[0].tasks;
  assert.equal(siteTask.state, 'review');
  assert.deepEqual(reviewTarget(siteTask), target);
  write('a', ['reviewer: null', 'reviewHours: "48"']);
  const errors = lintRepo(root);
  for (const key of Object.keys(target)) {
    assert.ok(errors.some(e => e.file.endsWith('/a.md') && e.problem.includes(key)));
    assert.ok(!Object.hasOwn(loadProject(root, 'core').tasks[0], key));
  }
  assert.equal(readiness(root, 'core', '2').localPass, false);
  write('a', []);
  assert.equal(readiness(root, 'core', '2').localPass, true);
  assert.equal(reviewTarget(projectSummaries(root, [])[0].tasks[0]), null);
});
