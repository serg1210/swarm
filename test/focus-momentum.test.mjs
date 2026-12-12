import test from 'node:test';
import assert from 'node:assert/strict';
import { momentum, pickTask, pickWeight } from '../src/pick.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const row = (ref, state, feature = null, size = 'M') => ({ task: { ref, feature, size }, state });
const siblings = [
  row('g/brakes', 'done', 'Car physics'),
  row('g/tyres', 'claimed', 'Car physics'),
  row('g/grip', 'open', 'Car physics', 'L'),
  row('g/drift', 'open', 'Car physics', 'S'),
  row('g/roads', 'open', '4K roads', 'S'),
  row('g/road-signs', 'done', '4K roads'),
  row('g/menu', 'open', null, 'S'),
  row('g/stuck', 'stuck', 'Car physics'),
];

test('momentum counts merged and claimed siblings of the same feature', () => {
  assert.equal(momentum(row('g/grip', 'open', 'Car physics'), siblings), 2);
  assert.equal(momentum(row('g/roads', 'open', '4K roads'), siblings), 1);
  assert.equal(momentum(row('g/menu', 'open'), siblings), 0);
  assert.equal(momentum(row('g/tyres', 'claimed', 'Car physics'), siblings), 1, 'a row does not count itself');
  assert.equal(momentum(row('g/x', 'open', ''), [row('g/y', 'done', '')]), 0);
});

test('pickTask draws by weight: momentum first, then size, never only one task', () => {
  const open = siblings.filter((r) => r.state === 'open');
  // grip: momentum 2, L -> 5 * 1; drift: momentum 2, S -> 5 * 3; roads: momentum 1, S -> 3 * 3; menu: 0, S -> 3.
  assert.deepEqual(open.map((r) => pickWeight(r, siblings)), [5, 15, 9, 3]);
  const total = 32;
  const at = (x) => pickTask(open, { siblings, random: () => x }).task.ref;
  assert.equal(at(0), 'g/grip');
  assert.equal(at(4.99 / total), 'g/grip');
  assert.equal(at(5 / total), 'g/drift');
  assert.equal(at(19.99 / total), 'g/drift');
  assert.equal(at(20 / total), 'g/roads');
  assert.equal(at(0.999), 'g/menu');
  // Over many draws the moving, small task wins most, and every open task gets some.
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const counts = {};
  for (let i = 0; i < 4000; i++) {
    const ref = pickTask(open, { siblings, random: rand }).task.ref;
    counts[ref] = (counts[ref] || 0) + 1;
  }
  assert.ok(counts['g/drift'] > counts['g/roads'] && counts['g/roads'] > counts['g/grip'] && counts['g/grip'] > counts['g/menu'], JSON.stringify(counts));
  assert.ok(counts['g/menu'] > 0);
  assert.equal(pickTask([], { siblings }), null);
  assert.equal(pickTask([row('solo', 'open')]).task.ref, 'solo');
});

test('the briefing puts the moving feature first', () => {
  const r = (ref, state, feature, size = 'S') => ({ project: 'g', projectName: 'Racing game', ref, title: `Do ${ref}`, size, state, feature });
  const tasksByRepo = { 'acme/race': [r('g/a-menu', 'open', null), r('g/b-grip', 'open', 'Car physics', 'M'), r('g/c-brakes', 'done', 'Car physics'), r('g/d-roads', 'open', '4K roads')] };
  const b = buildBriefing({ decision: { go: true }, registry: [], chosen: ['acme/race#g'], tasksByRepo, now: new Date('2026-11-17T20:00:00Z') });
  assert.equal(b.next.task, 'g/b-grip');
  const plain = buildBriefing({ decision: { go: true }, registry: [], chosen: ['acme/race#g'], tasksByRepo: { 'acme/race': [r('g/b', 'open', null, 'M'), r('g/a', 'open', null, 'M'), r('g/c', 'open', null, 'S')] }, now: new Date('2026-11-17T20:00:00Z') });
  assert.equal(plain.next.task, 'g/c');
});
