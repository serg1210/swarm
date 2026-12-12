import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReceipts } from '../src/ledger-filter.mjs';

const receipts = [
  { id: 'a', ts: '2026-10-31T23:59:59.999Z' },
  { id: 'b', ts: '2026-11-01T00:00:00.000Z' },
  { id: 'c', ts: '2026-11-15T12:00:00.000Z' },
  { id: 'd', ts: '2026-12-01T00:00:00.000Z' },
  { id: 'e' },
  { id: 'f', ts: 'not a time' },
];
const ids = (list) => list.map((r) => r.id);

test('no bounds returns everything, in order, as a new array', () => {
  const out = filterReceipts(receipts, {});
  assert.deepEqual(ids(out), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.notEqual(out, receipts);
  assert.deepEqual(ids(filterReceipts(receipts, { since: undefined, until: null })), ids(receipts));
});

test('since is inclusive and until is exclusive, with dates meaning the start of the UTC day', () => {
  assert.deepEqual(ids(filterReceipts(receipts, { since: '2026-11-01', until: '2026-12-01' })), ['b', 'c']);
  assert.deepEqual(ids(filterReceipts(receipts, { since: '2026-11-01' })), ['b', 'c', 'd']);
  assert.deepEqual(ids(filterReceipts(receipts, { until: '2026-11-01' })), ['a']);
});

test('bounds may be Date objects or ISO timestamps', () => {
  assert.deepEqual(ids(filterReceipts(receipts, { since: new Date('2026-11-15T12:00:00Z') })), ['c', 'd']);
  assert.deepEqual(ids(filterReceipts(receipts, { since: '2026-11-01T00:00:00.001Z', until: '2026-11-15T12:00:00.001Z' })), ['c']);
});

test('a since later than until gives an empty list', () => {
  assert.deepEqual(filterReceipts(receipts, { since: '2026-12-01', until: '2026-11-01' }), []);
});

test('an invalid bound throws a RangeError naming the value', () => {
  assert.throws(() => filterReceipts(receipts, { since: 'yesterday-ish' }), (e) => e instanceof RangeError && e.message.includes('yesterday-ish'));
  assert.throws(() => filterReceipts(receipts, { until: '2026-02-30' }), (e) => e instanceof RangeError && e.message.includes('2026-02-30'));
  assert.throws(() => filterReceipts(receipts, { since: new Date('nope') }), RangeError);
});

test('the input array is not modified', () => {
  const copy = structuredClone(receipts);
  filterReceipts(receipts, { since: '2026-11-01', until: '2026-12-01' });
  assert.deepEqual(receipts, copy);
});
