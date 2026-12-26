import test from 'node:test';
import assert from 'node:assert/strict';
import { milestoneProgress } from '../src/milestones.mjs';

// One version with a task per listed size, the first `done` of them merged.
function percent(sizes, done) {
  const tasks = sizes.map((size, i) => ({ id: `t${i}`, ref: `game/t${i}`, size }));
  const merged = new Set(tasks.slice(0, done).map((t) => t.id));
  const milestones = [{ id: '1.0', tasks: tasks.map((t) => t.id) }];
  return milestoneProgress({ tasks, milestones }, (t) => (merged.has(t.id) ? 'done' : 'open'))[0].percent;
}
const small = (n) => new Array(n).fill('S');

test('exact fractions give their exact percent', () => {
  assert.equal(percent(small(50), 29), 58);
  assert.equal(percent(small(25), 7), 28);
  assert.equal(percent(['L', 'M', 'M', ...small(18)], 3), 28, '7 of 25 by weight');
});

test('the percent is the whole part of the fraction for every version of up to 100 small tasks', () => {
  for (let total = 1; total <= 100; total++) {
    for (let done = 0; done <= total; done++) {
      const expected = (done * 100 - (done * 100) % total) / total;
      assert.equal(percent(small(total), done), expected, `${done} of ${total}`);
    }
  }
});

test('other fractions round down and an empty version stays at 0%', () => {
  assert.equal(percent(small(3), 1), 33);
  assert.equal(percent(small(200), 199), 99);
  assert.equal(percent([], 0), 0);
});
