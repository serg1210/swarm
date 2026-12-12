import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptImpact } from '../src/ledger.mjs';
import { impactSummary } from '../site/impact.mjs';

const good = { kind: 'receipt', valid: true, project: 'p', task: 'a', usage: { inputTokens: 24, outputTokens: 10 } };
const data = { generatedAt: '2026-12-01T01:02:00Z', syncedAt: Date.parse('2026-12-02T03:04:00Z'),
  projects: [{ open: 4, review: 1, merged: 99 }, { open: 1, review: 2 }] };

test('signed merges are distinct and usage shows coverage on partial data', () => {
  const impact = receiptImpact([good, { ...good, usage: undefined }, { ...good, task: 'b', usage: { inputTokens: 0, outputTokens: 0 } },
    { ...good, valid: false }, { ...good, kind: 'review' }]);
  assert.deepEqual(impact, { merged: 2, receipts: 3, reports: 1, tokens: 34 });
  const summary = impactSummary({ ...data, impact, live: true });
  assert.equal(summary.merged, '2');
  assert.equal(summary.open, '5');
  assert.equal(summary.review, '3');
  assert.equal(summary.tokens, '34');
  assert.match(summary.coverage, /1 of 3/);
  assert.match(summary.freshness, /GitHub updated.*Ledger built/);
});

test('an offline snapshot never claims zero pending reviews or current availability', () => {
  const summary = impactSummary({ ...data, live: false, impact: receiptImpact([good]) });
  assert.equal(summary.merged, '1');
  assert.equal(summary.open, '—');
  assert.equal(summary.review, '—');
  assert.match(summary.freshness, /Snapshot only/);
  const empty = impactSummary({ live: true, impact: receiptImpact([]) });
  assert.equal(empty.tokens, '—');
  assert.equal(empty.merged, '0');
  assert.equal(empty.open, '0');
  assert.equal(empty.review, '0');
  assert.equal(impactSummary({}).merged, '—');
  assert.equal(receiptImpact([{ ...good, usage: { inputTokens: '0', outputTokens: -2 } }]).tokens, null);
});
