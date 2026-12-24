import test from 'node:test';
import assert from 'node:assert/strict';
import { renderScorecard } from '../../../../src/scorecard.mjs';

const row = (model, v) => ({ model, merged: 1, submitted: 1, mergeRate: 1, avgAttempts: 1, costPerMerged: 1,
  rubric: { correctness: v, conventions: v, currentPractice: v, tests: v, dependencies: v } });
// Where each of the last five cells (the rubric scores) ends.
const ends = (line) => [...line.matchAll(/\S+/g)].slice(-5).map((m) => m.index + m[0].length);

test('a missing score ends where a score above it ends', () => {
  const [, scored, missing] = renderScorecard([row('a', 4.5), row('b', null)]).split('\n');
  assert.ok(!/\s$/.test(missing), 'no trailing whitespace');
  assert.equal(missing.length, scored.length);
  assert.deepEqual(ends(missing), ends(scored));
  assert.ok(missing.endsWith('–'));
});

test('scored rows are unchanged', () => {
  const [head, scored] = renderScorecard([row('a', 4.5)]).split('\n');
  assert.equal(head, 'model  merged/submitted  rate  attempts  $/merged  correct  conv  practice  tests  deps');
  assert.ok(scored.endsWith('   4.50  4.50      4.50   4.50  4.50'));
});
