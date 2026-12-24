import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseNotes } from '../../../../src/release.mjs';

const totalLine = (tokens) => releaseNotes({
  milestone: { title: 'v1', benefit: 'Faster exports' },
  tasks: [{ ref: 'core/a', title: 'A' }],
  receipts: [{ project: 'core', task: 'a', ts: '2026-12-01T00:00:00Z', signer: { handle: 'alex' }, usage: { inputTokens: tokens, outputTokens: 0 } }],
  shippedAt: '2026-12-02T00:00:00Z',
}).trim().split('\n').at(-1);

test('a total just under a million reads 1.0M', () => {
  assert.equal(totalLine(999_600), '1 task · 1.0M tokens · $0.00 of donated quota');
  assert.equal(totalLine(999_999), '1 task · 1.0M tokens · $0.00 of donated quota');
});

test('other totals keep their current form', () => {
  assert.equal(totalLine(999_400), '1 task · 999k tokens · $0.00 of donated quota');
  assert.equal(totalLine(113_000), '1 task · 113k tokens · $0.00 of donated quota');
  assert.equal(totalLine(1_500_000), '1 task · 1.5M tokens · $0.00 of donated quota');
  assert.equal(totalLine(512), '1 task · 512 tokens · $0.00 of donated quota');
});
