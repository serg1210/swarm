import test from 'node:test';
import assert from 'node:assert/strict';
import { projectView } from '../src/project-view.mjs';

const task = (id, state, mine = false) => ({ ref: 'core/' + id, title: id.toUpperCase(), state, mine });
const lines = (tasks, milestone = null) => projectView({ name: 'Swarm core', repo: 'o/r', tasks, milestone }).text.split('\n');

test('the summary says task for a project with exactly one task', () => {
  assert.equal(lines([task('a', 'done', true)])[0], 'Swarm core · 1 of 1 task merged · 1 yours');
  assert.equal(lines([task('a', 'open')])[0], 'Swarm core · 0 of 1 task merged · 0 yours');
});

test('the noun follows the number of tasks, not the number merged', () => {
  assert.equal(lines([])[0], 'Swarm core · 0 of 0 tasks merged · 0 yours');
  assert.equal(lines([task('a', 'done'), task('b', 'open')])[0], 'Swarm core · 1 of 2 tasks merged · 0 yours');
  assert.equal(lines([task('a', 'done', true), task('b', 'done')])[0], 'Swarm core · 2 of 2 tasks merged · 1 yours');
});

test('the task and milestone lines stay the same for one task', () => {
  assert.deepEqual(lines([task('a', 'open')], { title: 'v1.0', percent: 50, estimate: 'May' }).slice(1), [
    'A · Open',
    'v1.0 · 50% ready · estimated May',
  ]);
});
