import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalHistory } from '../site/proposal-history.mjs';

const key = { repo: 'org/code', id: 14 };
const issue = (number, state) => ({ ...key, number, state });
const closed = issue(8, 'closed');
const pending = issue(12, 'open');
const old = Object.freeze([closed, issue(3, 'closed'), { ...pending, id: 15 }]);

test('partial history cannot resolve to closed or missing, even with an unrelated open match', () => {
  for (const complete of [false, undefined, null, 'true']) {
    for (const records of [[], old]) {
      assert.deepEqual(proposalHistory(key, records, complete), { state: 'unknown', record: null });
    }
  }
  assert.deepEqual(proposalHistory(key, old, true), { state: 'closed', record: closed });
  assert.deepEqual(proposalHistory(key, [], true), { state: 'missing', record: null });
});

test('earliest matching open proposal wins on partial and complete reads', () => {
  const records = Object.freeze([...old, issue(19, 'open'), pending, issue(20, 'closed')]);
  for (const complete of [true, false]) {
    assert.deepEqual(proposalHistory(key, records, complete), { state: 'pending', record: pending });
  }
});
