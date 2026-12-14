import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReceipts } from '../src/ledger-filter.mjs';

const receipts = [
  { task: 'old', ts: '2001-12-02T00:00:00Z' },
  { task: 'loose', ts: 'Sat, 05 Dec 2026 12:00:00 GMT' }, // receipt times are still read loosely
  { task: 'new', ts: '2026-12-05T00:00:00Z' },
];
const ids = (list) => list.map((r) => r.task).join(',');

test('--since and --until reject strings Date.parse would read as another date', () => {
  for (const value of ['12/01', 'Dec 1', '5', '2026-02-30T00:00:00Z', '2026-12-01T00:00', '2026-12-01 00:00:00Z']) {
    for (const name of ['since', 'until']) {
      assert.throws(() => filterReceipts(receipts, { [name]: value }),
        (e) => e instanceof RangeError && e.message === `--${name} is not a valid date: ${value}`, `--${name} ${value}`);
    }
  }
});

test('days, timestamps with Z or an offset and Date objects keep their meaning', () => {
  assert.equal(ids(filterReceipts(receipts, { since: ' 2026-12-05 ' })), 'loose,new');
  assert.equal(ids(filterReceipts(receipts, { since: '2026-12-05T01:00:00+02:00' })), 'loose,new');
  assert.equal(ids(filterReceipts(receipts, { until: '2026-12-05T00:00:00Z' })), 'old');
  assert.equal(ids(filterReceipts(receipts, { since: new Date('2026-12-01T00:00:00Z') })), 'loose,new');
});
