import test from 'node:test';
import assert from 'node:assert/strict';
import { starterCount, eligible } from '../src/starter-count.mjs';
import { planSupply } from '../src/refill-queue.mjs';

test('only confirmed publication or independently checked legacy rows contribute to the starter supply', () => {
  const row = { repo: 'org/app', ref: 'core/start', size: 'S', state: 'open', claimable: true };
  const rows = [false, null, undefined, 1, 'true', true].map((published, i) => ({ ...row, published, ref: 'core/start-' + i }));
  rows.push(row, { ...row, available: false, published: true }, { ...row, claims: [{}], published: true });
  assert.deepEqual(rows.map(eligible), [false, false, false, false, false, true, true, false, false]);
  assert.deepEqual(starterCount(rows, 3), { count: 2, shortage: 1, repositories: 1 });
  assert.deepEqual(planSupply(rows, [], [], 3).suggestions.map(s => s.ref), ['core/start-5', 'core/start']);
});
