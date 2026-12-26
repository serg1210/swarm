import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseNotes } from '../src/release.mjs';

const shown = (inputTokens, outputTokens = 0) => releaseNotes({
  milestone: { title: 'v1', benefit: 'Faster builds' },
  tasks: [{ ref: 'core/a', title: 'A' }],
  receipts: [{ project: 'core', task: 'a', ts: '2026-10-09T12:00:00Z', signer: { handle: 'dev' }, usage: { inputTokens, outputTokens } }],
  shippedAt: '2026-10-10T00:00:00Z',
}).match(/ · (\S+) tokens · /)[1];

test('token totals switch to millions where thousands would round to 1000k', () => {
  assert.equal(shown(999_499), '999k');
  assert.equal(shown(999_500), '1.0M');
  assert.equal(shown(999_999), '1.0M');
  assert.equal(shown(1_000_000), '1.0M');
});

test('the switch applies to input and output tokens together', () => {
  assert.equal(shown(900_000, 99_499), '999k');
  assert.equal(shown(900_000, 99_500), '1.0M');
});

test('totals away from a million keep their form', () => {
  assert.equal(shown(0), '0');
  assert.equal(shown(999), '999');
  assert.equal(shown(1_000), '1k');
  assert.equal(shown(113_000), '113k');
  assert.equal(shown(1_500_000), '1.5M');
});
