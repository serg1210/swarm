import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReceipts } from '../src/ledger-filter.mjs';

const receipts = [
  { task: 'a', ts: '2026-10-31T23:59:59.999Z' },
  { task: 'b', ts: '2026-11-01T00:00:00.000Z' },
  { task: 'c', ts: '2026-11-30T23:59:59.999Z' },
  { task: 'd', ts: '2026-12-01T00:00:00.000Z' },
  { task: 'e' },
  { task: 'f', ts: 'garbage' },
];
const ids = (list) => list.map((r) => r.task).join('');

test('filterReceipts selects a month: since inclusive, until exclusive', () => {
  assert.equal(ids(filterReceipts(receipts, { since: '2026-11-01', until: '2026-12-01' })), 'bc');
  assert.equal(ids(filterReceipts(receipts, { since: new Date('2026-11-01T00:00:00Z') })), 'bcd');
  assert.equal(ids(filterReceipts(receipts, { until: '2026-11-01T00:00:00.000Z' })), 'a');
});

test('filterReceipts drops receipts without a usable ts only when bounded', () => {
  assert.equal(ids(filterReceipts(receipts)), 'abcdef');
  assert.equal(ids(filterReceipts(receipts, { since: '2000-01-01' })), 'abcd');
});

test('filterReceipts gives nothing when since is after until, and keeps the input intact', () => {
  const copy = structuredClone(receipts);
  assert.deepEqual(filterReceipts(receipts, { since: '2026-12-01', until: '2026-11-01' }), []);
  assert.deepEqual(receipts, copy);
});

test('filterReceipts rejects bad bounds with a RangeError naming the value', () => {
  for (const bad of ['yesterday', '1', '2026-13-45', new Date('nope')]) {
    assert.throws(() => filterReceipts(receipts, { since: bad }), (err) => err instanceof RangeError && err.message.includes(String(bad)));
  }
});
