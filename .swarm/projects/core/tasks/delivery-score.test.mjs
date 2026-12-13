import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryScore } from '../../../../src/delivery-score.mjs';

const dueAt = '2027-01-10T12:00:00Z', now = '2027-01-14T12:00:00Z';
const late = '2027-01-11T12:00:00Z', revisedAt = '2027-01-12T12:00:00Z';
const score = entries => deliveryScore(entries.map((e, i) => ({ id: String(i), dueAt, ...e })), now);
test('a revised target and overdue work both count as original misses', () => {
  const s = score([{ revisedAt, availableAt: late }, { mergedAt: dueAt }]);
  assert.equal(s.due, 2);
  assert.equal(s.kept, 0);
});

test('count all due once, including a one-second miss and withdrawal', () => {
  const s = score([{ availableAt: '2027-01-10T04:00:00-08:00' },
    { availableAt: '2027-01-10T12:00:01Z' }, { withdrawn: true },
    { reduced: true, availableAt: dueAt }, { dueAt: null }, { dueAt: '2027-01-15T12:00:00Z' }]);
  assert.equal(s.due, 4);
  assert.equal(s.kept, 1);
  assert.equal(s.undated, 1);
  assert.equal(s.future, 1);
  assert.equal(score([]).due, 0);
  assert.equal(deliveryScore([{id:'a', dueAt, availableAt:dueAt}], dueAt).kept, 1);
});
