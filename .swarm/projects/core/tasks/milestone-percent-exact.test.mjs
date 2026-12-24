import test from 'node:test';
import assert from 'node:assert/strict';
import { milestoneProgress, milestoneLine } from '../../../../src/milestones.mjs';

// One version of `total` small tasks, the first `done` of them merged.
function version(done, total) {
  const tasks = Array.from({ length: total }, (_, i) => ({ id: 't' + i, ref: 'p/t' + i, size: 'S' }));
  const [m] = milestoneProgress({ tasks, milestones: [{ id: 'v1', tasks: tasks.map((t) => t.id) }] },
    (t) => (Number(t.id.slice(1)) < done ? 'done' : 'open'));
  return m;
}

test('exact fractions give their exact percent', () => {
  assert.equal(version(29, 50).percent, 58);
  assert.equal(version(7, 25).percent, 28);
  assert.match(milestoneLine(version(29, 50)), /^58% ready/);
});

test('other fractions still round down', () => {
  assert.equal(version(1, 3).percent, 33);
  assert.equal(version(2, 3).percent, 66);
  assert.equal(version(49, 50).percent, 98);
  assert.equal(version(50, 50).percent, 100);
  assert.equal(version(0, 4).percent, 0);
});
