import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { taskTemplate } from '../../../../src/task-template.mjs';
import { parseFrontmatter } from '../../../../src/util.mjs';
import { lintRepo } from '../../../../src/lint.mjs';
import { loadProjects } from '../../../../src/project.mjs';
import { openTasks } from '../../../../src/worker.mjs';

/** What a volunteer would be offered after this task file is saved in a project. */
function offered(text) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-new-task-draft-'));
  try {
    const dir = path.join(root, '.swarm', 'projects', 'demo');
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ verify: [{ name: 'tests', run: 'npm test' }] }));
    fs.writeFileSync(path.join(dir, 'tasks', 'place-road.md'), text);
    assert.deepEqual(lintRepo(root), []);
    return openTasks(loadProjects(root), root, new Map()).filter((r) => r.state === 'open').map((r) => r.task.ref);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('a saved skeleton is a draft, so it is not offered', () => {
  const text = taskTemplate({ title: 'Place a road', paths: ['src/grid.mjs'] });
  assert.equal(parseFrontmatter(text).meta.status, 'draft');
  assert.deepEqual(offered(text), []);
});

test('it is offered once the maintainer sets it to ready', () => {
  const text = taskTemplate({ title: 'Place a road', paths: ['src/grid.mjs'] });
  const line = text.split('\n').find((l) => l.startsWith('status:'));
  assert.ok(line, 'the status has a line of its own to edit');
  assert.deepEqual(offered(text.replace(line, 'status: ready')), ['demo/place-road']);
});

test('every other field and the text stay as they were', () => {
  const { meta, body } = parseFrontmatter(taskTemplate({
    title: 'x', size: 'M', paths: ['a'], verify: ['node --test'], outcome: 'o', feature: 'f', scope: 'cut',
  }));
  assert.deepEqual(meta, { title: 'x', status: 'draft', size: 'M', paths: ['a'], verify: ['node --test'], outcome: 'o', feature: 'f', scope: 'cut' });
  assert.match(body, /## Goal\n\S[\s\S]*## Acceptance\n- \S/);
  assert.deepEqual(parseFrontmatter(taskTemplate({ title: 'x' })).meta, { title: 'x', status: 'draft', size: 'S', paths: [] });
  assert.throws(() => taskTemplate({ title: 'x', size: 'XL' }), RangeError);
  assert.throws(() => taskTemplate({ title: ' ' }), TypeError);
});
