import test from 'node:test';
import assert from 'node:assert/strict';
import { impactSummary } from '../../../../site/impact.mjs';

test('token coverage reads "1 of 1 receipt" for a single receipt', () => {
  const { coverage } = impactSummary({ impact: { merged: 1, reports: 1, receipts: 1, tokens: 500 } });
  assert.equal(coverage, 'Reported by 1 of 1 receipt');
});

test('coverage keeps the plural and the empty state', () => {
  assert.equal(impactSummary({ impact: { merged: 3, reports: 2, receipts: 3, tokens: 900 } }).coverage, 'Reported by 2 of 3 receipts');
  assert.equal(impactSummary({ impact: { merged: 1, reports: 0, receipts: 1, tokens: 0 } }).coverage, 'No usage reported');
});
