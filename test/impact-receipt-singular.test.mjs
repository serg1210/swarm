import test from 'node:test';
import assert from 'node:assert/strict';
import { impactSummary } from '../site/impact.mjs';

const coverage = impact => impactSummary({ impact }).coverage;

test('a single receipt that reported usage reads "1 of 1 receipt"', () => {
  assert.equal(coverage({ reports: 1, receipts: 1, tokens: 500 }), 'Reported by 1 of 1 receipt');
});

test('other receipt counts keep the plural', () => {
  assert.equal(coverage({ reports: 2, receipts: 3, tokens: 900 }), 'Reported by 2 of 3 receipts');
  assert.equal(coverage({ reports: 1, receipts: 3, tokens: 34 }), 'Reported by 1 of 3 receipts');
  assert.equal(coverage({ reports: 2, receipts: 2, tokens: 10 }), 'Reported by 2 of 2 receipts');
});

test('unmeasured usage keeps the empty state', () => {
  assert.equal(coverage({ reports: 0, receipts: 1, tokens: 0 }), 'No usage reported');
  assert.equal(coverage({ reports: 1, receipts: 1, tokens: 0 }), 'No usage reported');
  assert.equal(coverage({ reports: 2, receipts: 1, tokens: 500 }), 'No usage reported');
  assert.equal(coverage(undefined), 'No usage reported');
});

test('the rest of the summary is unchanged for a single receipt', () => {
  const summary = impactSummary({ impact: { merged: 1, reports: 1, receipts: 1, tokens: 500 }, live: true,
    projects: [{ open: 4, review: 1 }, { open: 1, review: 2 }] });
  assert.equal(summary.merged, '1');
  assert.equal(summary.open, '5');
  assert.equal(summary.review, '3');
  assert.equal(summary.tokens, (500).toLocaleString());
  assert.match(summary.freshness, /GitHub updated.*Ledger built/);
});
