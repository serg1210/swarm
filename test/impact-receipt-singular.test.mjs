import test from 'node:test';
import assert from 'node:assert/strict';
import { impactSummary } from '../site/impact.mjs';

test('a single receipt reads "1 of 1 receipt"', () => {
  const summary = impactSummary({ impact: { merged: 1, reports: 1, receipts: 1, tokens: 500 } });
  assert.equal(summary.coverage, 'Reported by 1 of 1 receipt');
  assert.equal(summary.tokens, (500).toLocaleString());
  assert.equal(summary.merged, (1).toLocaleString());
});

test('other receipt counts keep the plural', () => {
  assert.equal(impactSummary({ impact: { merged: 3, reports: 2, receipts: 3, tokens: 900 } }).coverage, 'Reported by 2 of 3 receipts');
  assert.equal(impactSummary({ impact: { merged: 2, reports: 2, receipts: 2, tokens: 900 } }).coverage, 'Reported by 2 of 2 receipts');
});

test('unmeasured usage still reads "No usage reported"', () => {
  assert.equal(impactSummary({ impact: { merged: 1, reports: 0, receipts: 1, tokens: 0 } }).coverage, 'No usage reported');
  assert.equal(impactSummary({ impact: { merged: 1, reports: 1, receipts: 1, tokens: 0 } }).coverage, 'No usage reported');
  assert.equal(impactSummary({}).coverage, 'No usage reported');
});
