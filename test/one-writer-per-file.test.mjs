import test from 'node:test';
import assert from 'node:assert/strict';
import { openTasks } from '../src/worker.mjs';
import { firstPreview } from '../src/first.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const task = (id, paths, extra = {}) => ({ id, ref: `core/${id}`, project: 'core', title: id, size: 'S', status: 'ready', paths, after: [], verify: [], ...extra });
const project = (tasks, extra = {}) => ({ id: 'core', name: 'Core', limits: { exclusivePaths: ['src/**'] }, replication: 1, verify: [{ name: 't', run: 'true' }], tasks, ...extra });
const rows = (p, claims) => openTasks([p], '/nonexistent', new Map(claims));
const states = (p, claims) => rows(p, claims).map((r) => r.state);
const entry = { worker: 'a'.repeat(16), mine: false };

test('a waiting task opens again when the other claim is gone', () => {
  const p = project([task('a', ['src/x.mjs']), task('b', ['src/x.mjs'])]);
  assert.deepEqual(states(p, [['core/a', [entry]]]), ['claimed', 'waiting']);
  assert.deepEqual(states(p, [['core/a', []]]), ['open', 'open']);
  assert.deepEqual(states(p, []), ['open', 'open']);
});

test('a task with room for a second worker does not wait for its own claim', () => {
  const p = project([task('a', ['src/x.mjs']), task('b', ['src/x.mjs'])], { replication: 2 });
  assert.deepEqual(states(p, [['core/a', [entry]]]), ['open', 'waiting']);
});

test('an unfinished task that is no longer offered still holds its file', () => {
  const p = project([task('a', ['src/x.mjs'], { status: 'draft' }), task('b', ['src/x.mjs'])]);
  assert.deepEqual(states(p, [['core/a', [entry]]]), ['draft', 'waiting']);
});

test('paths given as text instead of a list hold nothing', () => {
  const p = project([task('a', 'src/x.mjs'), task('b', ['src/x.mjs']), task('c', 'src/x.mjs')]);
  assert.deepEqual(states(p, [['core/a', [entry]]]), ['claimed', 'open', 'open']);
});

test('a waiting task is neither started nor counted as open', () => {
  const all = rows(project([task('a', ['src/x.mjs']), task('b', ['src/x.mjs'])]), [['core/a', [entry]]]);
  assert.equal(firstPreview(all.filter((r) => r.state === 'waiting')).task, null);
  const repo = 'o/r';
  const b = buildBriefing({ chosen: [repo], tasksByRepo: { [repo]: all.map((r) => ({ project: 'core', projectName: 'Core', ref: r.task.ref, title: r.task.title, size: 'S', state: r.state })) } });
  assert.equal(b.projects[0].openTasks, 0);
  assert.equal(b.next, null);
});
