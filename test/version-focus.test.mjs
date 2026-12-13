import test from 'node:test';
import assert from 'node:assert/strict';
import { versionFocus } from '../src/milestones.mjs';
import { pickTask, pickWeight } from '../src/pick.mjs';

const row = (ref, state = 'open') => ({ task: { ref, project: ref.split('/')[0], feature: 'Play', size: 'S' }, state });

test('each project advances separately, skipping missing versions but keeping the next loaded one even if done', () => {
  const milestones = [['a', 'missing'], ['b'], ['archived'], ['c'], ['d']].map((tasks, i) => ({ id: String(i), tasks }));
  const projects = [{ id: 'game', milestones }, { id: 'app', milestones }, { id: 'other' }];
  const rows = [row('game/a', 'done'), row('game/b', 'claimed'), row('game/c', 'done'), row('game/d'),
    row('app/a'), row('app/b'), row('other/a')];
  assert.deepEqual(versionFocus(projects, rows), {
    current: new Set(['game/b', 'app/a']),
    next: new Set(['game/c', 'app/b']),
  });
});

test('version weights scale momentum and size without excluding backlog tasks', () => {
  const candidates = [row('game/backlog'), row('game/now'), row('game/later')];
  const siblings = [...candidates, row('game/merged', 'done')];
  const focus = { current: new Set(['game/now']), next: new Set(['game/later']) };
  assert.deepEqual(candidates.map((r) => pickWeight(r, siblings)), [9, 9, 9]);
  assert.deepEqual(candidates.map((r) => pickWeight(r, siblings, { focus })), [9, 27, 13.5]);
  const draw = (x) => pickTask(candidates, { siblings, focus, random: () => x });
  assert.equal(draw(0.1), candidates[0]);
  assert.equal(draw(0.2), candidates[1]);
  assert.equal(draw(0.8), candidates[2]);
});
