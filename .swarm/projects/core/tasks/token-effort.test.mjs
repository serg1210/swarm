import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TOKENS, receiptSamples, tokensBySize, versionEffort, dailyTokens, effortHours } from '../../../../src/effort.mjs';

const receipt = (project, task, inputTokens, outputTokens, ts = '2026-12-12T10:00:00Z') => ({ project, task, ts, usage: { inputTokens, outputTokens, costUsd: 0.1 } });

test('defaults are frozen medians from this repository', () => {
  assert.deepEqual({ ...DEFAULT_TOKENS }, { S: 113000, M: 512000, L: 1380000 });
  assert.ok(Object.isFrozen(DEFAULT_TOKENS));
});

test('receiptSamples adds input and output and skips empty usage', () => {
  const sizes = { 'core/a': 'S', 'core/b': 'L' };
  const samples = receiptSamples([
    receipt('core', 'a', 100, 20),
    receipt('core', 'b', 1000, 0),
    receipt('core', 'c', 50, 50),
    receipt('core', 'd', 0, 0),
    { project: 'core', task: 'e', ts: '2026-12-12T10:00:00Z' },
  ], (ref) => sizes[ref]);
  assert.deepEqual(samples, [
    { size: 'S', tokens: 120, ts: '2026-12-12T10:00:00Z' },
    { size: 'L', tokens: 1000, ts: '2026-12-12T10:00:00Z' },
    { size: 'M', tokens: 100, ts: '2026-12-12T10:00:00Z' },
  ]);
});

test('tokensBySize takes medians and falls back to defaults', () => {
  const by = tokensBySize([
    { size: 'S', tokens: 10 }, { size: 'S', tokens: 30 }, { size: 'S', tokens: 20 },
    { size: 'M', tokens: 100 }, { size: 'M', tokens: 201 },
    { size: 'X', tokens: 5 }, { size: 'L', tokens: -4 }, { size: 'L', tokens: NaN },
  ]);
  assert.deepEqual(by, { S: 20, M: 151, L: DEFAULT_TOKENS.L });
  assert.deepEqual(tokensBySize([]), { ...DEFAULT_TOKENS });
});

test('versionEffort counts only unfinished tasks', () => {
  const by = { S: 1, M: 10, L: 100 };
  assert.equal(versionEffort([{ size: 'S', state: 'open' }, { size: 'L', state: 'review' }, { size: 'M', state: 'done' }, { size: '?', state: 'working' }], by), 111);
  assert.equal(versionEffort([], by), 0);
});

test('dailyTokens averages the last days', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const samples = [
    { size: 'S', tokens: 700, ts: '2026-12-12T11:00:00Z' },
    { size: 'S', tokens: 700, ts: '2026-12-01T11:00:00Z' },
    { size: 'S', tokens: 999, ts: '2026-11-01T11:00:00Z' },
    { size: 'S', tokens: 999, ts: '2026-12-13T11:00:00Z' },
  ];
  assert.equal(dailyTokens(samples, { now }), 100);
  assert.equal(dailyTokens(samples, { now, days: 7 }), 100);
});

test('effortHours adds a 50% safety factor', () => {
  assert.equal(effortHours(1000, 1000), 36);
  assert.equal(effortHours(0, 1000), 0);
  assert.equal(effortHours(1000, 0), null);
  assert.equal(effortHours(1000, NaN), null);
  assert.equal(effortHours(1000, -5), null);
});
