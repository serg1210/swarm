import test from 'node:test';
import assert from 'node:assert/strict';
import { starterCandidates } from '../../../../src/starter-replenish.mjs';

test('maintainer exclusions take priority over stale invitation labels', () => {
  const rows = ['Duplicate', ' invalid ', 'WONTFIX', 'documentation', 'bug', 'help'].map((name, i) => ({
    number: i + 1, title: 'Change ' + i, state: 'open', locked: false, assignees: [],
    labels: [{ name: 'help wanted' }, { name }],
  }));
  assert.deepEqual(starterCandidates(rows, [], 2), [4, 5]);
  assert.deepEqual(starterCandidates(rows, [4], 2), [5, 6]);
  assert.deepEqual(starterCandidates([{ ...rows[3], labels: [{ name: ' Good First Issue ' }] }], [], 1), [4]);
});
