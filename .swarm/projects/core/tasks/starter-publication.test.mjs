import test from 'node:test';
import assert from 'node:assert/strict';
import { planSupply } from '../../../../src/refill-queue.mjs';

test('only confirmed or independently checked rows count and yield suggestions', () => {
  const base = { repo: 'team/app', state: 'open', size: 'S', claimable: true };
  const rows = [false, null, 'yes', true].map((published, i) => ({ ...base, published, ref: 'core/task-' + i }));
  rows.push({ ...base, ref: 'core/legacy' }, { ...base, ref: 'core/hidden', unpublished: true });
  const result = planSupply(rows, [], [], 5);
  assert.equal(result.count, 2);
  assert.equal(result.shortage, 3);
  assert.deepEqual(result.suggestions.map(t => t.ref), ['core/task-3', 'core/legacy']);
});
