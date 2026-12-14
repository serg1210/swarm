import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReceipts } from '../../../../src/ledger-filter.mjs';

const receipts = [{ task: 'old', ts: '2010-01-01T00:00:00Z' }, { task: 'new', ts: '2026-12-05T00:00:00Z' }];
const ids = (list) => list.map((r) => r.task).join(',');

test('dates that are not YYYY-MM-DD or an ISO timestamp are rejected', () => {
  for (const since of ['12/01', 'Dec 1', '5', '2026-02-30T00:00:00Z']) {
    assert.throws(() => filterReceipts(receipts, { since }), (e) => e instanceof RangeError && e.message.includes(since), `--since ${since}`);
  }
});

test('days, ISO timestamps and Date objects still work', () => {
  assert.equal(ids(filterReceipts(receipts, { since: '2026-12-01' })), 'new');
  assert.equal(ids(filterReceipts(receipts, { since: '2026-12-01T00:00:00Z' })), 'new');
  assert.equal(ids(filterReceipts(receipts, { until: '2026-12-05T00:00:00.001+00:00' })), 'old,new');
  assert.equal(ids(filterReceipts(receipts, { until: new Date('2026-12-01T00:00:00Z') })), 'old');
});
