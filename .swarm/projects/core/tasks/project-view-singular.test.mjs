import test from 'node:test';
import assert from 'node:assert/strict';
import { projectView } from '../../../../src/project-view.mjs';

const task = (id, state, mine = false) => ({ ref: 'core/' + id, title: id.toUpperCase(), state, mine });
const firstLine = (tasks) => projectView({ name: 'Swarm core', repo: 'o/r', tasks, milestone: null }).text.split('\n')[0];

test('one task reads in the singular', () => {
  assert.equal(firstLine([task('a', 'done', true)]), 'Swarm core · 1 of 1 task merged · 1 yours');
  assert.equal(firstLine([task('a', 'open')]), 'Swarm core · 0 of 1 task merged · 0 yours');
});

test('other counts keep the plural', () => {
  assert.equal(firstLine([task('a', 'done'), task('b', 'open')]), 'Swarm core · 1 of 2 tasks merged · 0 yours');
  assert.equal(firstLine([]), 'Swarm core · 0 of 0 tasks merged · 0 yours');
});
