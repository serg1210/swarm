import test from 'node:test';
import assert from 'node:assert/strict';
import { hallOfFame } from '../../../../src/fame.mjs';

const worker = (id, handle, tasks) => ({ id, handle, tasks, costUsd: 0, linesChanged: 0, last: '2026-12-01T00:00:00Z' });
const now = new Date('2026-12-02T00:00:00Z');

test('anonymous workers stay separate and unlinked', () => {
  const people = hallOfFame({ workers: [worker('a', 'anon', 3), worker('b', 'anon', 2)] }, { now });
  assert.deepEqual(people.map((p) => [p.handle, p.tasks]), [['anon', 3], ['anon', 2]]);
  for (const p of people) {
    assert.equal(p.profile, null);
    assert.equal(p.avatar, null);
  }
});

test('named workers are still grouped by handle', () => {
  const [p] = hallOfFame({ workers: [worker('a', 'Alice', 3), worker('b', 'alice', 2)] }, { now });
  assert.equal(p.tasks, 5);
  assert.deepEqual(p.ids, ['a', 'b']);
  assert.equal(p.profile, 'https://github.com/Alice');
});
