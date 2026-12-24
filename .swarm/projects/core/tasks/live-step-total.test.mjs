import test from 'node:test';
import assert from 'node:assert/strict';
import { liveFeed } from '../../../../site/live.mjs';

const now = Date.parse('2026-12-01T12:00:00Z');
const claims = [{ ref: 'core/a', key: 'k', who: 'bob', t: '2026-12-01T11:50:00Z' }];
const counter = (step, total) => {
  const doc = { kind: 'progress', task: 'core/a', signer: { id: 'k' }, status: 'Testing', step, total };
  const body = '<!-- swarm:progress ' + btoa(JSON.stringify(doc)) + ' -->';
  const [e] = liveFeed([{ id: 2, body, user: { login: 'bob' }, created_at: '2026-12-01T11:59:00Z' }], { now, claims });
  return [e.step, e.total];
};

test('a step past its total shows no counter', () => {
  assert.deepEqual(counter(7, 5), [null, null]);
  assert.deepEqual(counter(2, 1), [null, null]);
});

test('valid counters are kept', () => {
  assert.deepEqual(counter(3, 5), [3, 5]);
  assert.deepEqual(counter(5, 5), [5, 5]);
});
