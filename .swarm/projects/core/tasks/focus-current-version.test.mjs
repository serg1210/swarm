import test from 'node:test';
import assert from 'node:assert/strict';
import { pickWeight, pickTask } from '../../../../src/pick.mjs';
import { versionFocus } from '../../../../src/milestones.mjs';

const row = (ref, size = 'S') => ({ task: { ref, size, project: ref.split('/')[0] }, state: 'open' });

test('focus multiplies the weight of current and next version tasks', () => {
  const r = row('core/a');
  const base = pickWeight(r, []);
  const focus = { current: new Set(['core/a']), next: new Set(['core/b']) };
  assert.equal(pickWeight(r, [], { focus }), base * 3);
  assert.equal(pickWeight(row('core/b'), [], { focus }), pickWeight(row('core/b'), []) * 1.5);
  assert.equal(pickWeight(row('core/c'), [], { focus }), pickWeight(row('core/c'), []));
});

test('no focus leaves weights exactly as before', () => {
  const r = row('core/a', 'M');
  assert.equal(pickWeight(r, [], {}), pickWeight(r, []));
  assert.equal(pickWeight(r, [], { focus: { current: new Set(), next: new Set() } }), pickWeight(r, []));
});

test('pickTask passes focus through', () => {
  const x = row('core/x');
  const y = row('core/y');
  const random = () => 0.3;
  assert.equal(pickTask([x, y], { siblings: [], random }), x);
  assert.equal(pickTask([x, y], { siblings: [], random, focus: { current: new Set(['core/y']), next: new Set() } }), y);
});

test('versionFocus finds the first unfinished version and the one after it', () => {
  const projects = [
    { id: 'core', milestones: [{ id: '1', tasks: ['a', 'b'] }, { id: '2', tasks: ['c'] }, { id: '3', tasks: ['d'] }] },
    { id: 'gtm' },
  ];
  const rows = (states) => Object.entries(states).map(([id, state]) => ({ task: { ref: `core/${id}` }, state }));

  let f = versionFocus(projects, rows({ a: 'done', b: 'open', c: 'open', d: 'open' }));
  assert.deepEqual([...f.current].sort(), ['core/a', 'core/b']);
  assert.deepEqual([...f.next], ['core/c']);

  f = versionFocus(projects, rows({ a: 'done', b: 'done', c: 'claimed', d: 'open' }));
  assert.deepEqual([...f.current], ['core/c']);
  assert.deepEqual([...f.next], ['core/d']);

  f = versionFocus(projects, rows({ b: 'done', c: 'open', d: 'open' }));
  assert.deepEqual([...f.current], ['core/c'], 'a task with no row is ignored, so version 1 counts as done');
  assert.deepEqual([...f.next], ['core/d']);

  f = versionFocus(projects, rows({ c: 'open', d: 'open' }));
  assert.deepEqual([...f.current], ['core/c'], 'a version with no loaded tasks is skipped');
  assert.deepEqual([...f.next], ['core/d']);

  f = versionFocus(projects, rows({ a: 'done', b: 'done', c: 'done', d: 'done' }));
  assert.equal(f.current.size, 0);
  assert.equal(f.next.size, 0);
});
