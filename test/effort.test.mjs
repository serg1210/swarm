import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TOKENS, receiptSamples, tokensBySize, versionEffort, dailyTokens, effortHours } from '../src/effort.mjs';

test('only receipts with measurable work contribute to the per-size estimate', () => {
  const ts = '2026-12-12T12:00:00Z';
  const receipt = (task, inputTokens, outputTokens) => ({ project: 'p', task, ts, usage: { inputTokens, outputTokens } });
  const samples = receiptSamples([
    receipt('a', 20, 10), receipt('a', 9, 0), receipt('archived', 1, 1),
    receipt('a', Infinity, 1), receipt('a', NaN, 10), receipt('a', 0, 0), {},
  ], (ref) => ref === 'p/a' ? 'S' : 'constructor');
  assert.deepEqual(samples, [{ size: 'S', tokens: 30, ts }, { size: 'S', tokens: 9, ts }, { size: 'M', tokens: 2, ts }]);
  const medians = tokensBySize([...samples, { size: 'L', tokens: '42' }, { size: 'M', tokens: -10 }]);
  assert.deepEqual(medians, { S: 20, M: 2, L: DEFAULT_TOKENS.L });
  assert.equal(versionEffort([{ size: 'S', state: 'review' }, { size: 'toString' }, { size: 'L', state: 'done' }], medians), 22);
});

test('the donation window excludes its start and future receipts and counts idle days', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const sample = (offset, tokens = 100) => ({ ts: new Date(+now + offset).toISOString(), tokens });
  const samples = [sample(-172_800_000, 600), sample(-172_799_999, 200), sample(0), sample(1, 50)];
  assert.equal(dailyTokens(samples, { now, days: 2 }), 150);
  assert.equal(dailyTokens(samples, { now, days: 1 }), 100);
  assert.equal(dailyTokens(samples, { now, days: 3 }), 300);
  assert.equal(dailyTokens([sample(0)], { now }), 100 / 14);
});

test('a finished version needs no time even with no donations', () => {
  assert.equal(effortHours(0, 0), 0);
  assert.equal(effortHours(75, 150), 18);
  for (const rate of [Infinity, NaN, 0, -1, '5']) assert.equal(effortHours(1, rate), null);
});
