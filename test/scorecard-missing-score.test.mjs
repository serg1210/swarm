import test from 'node:test';
import assert from 'node:assert/strict';
import { modelScorecard, renderScorecard } from '../src/scorecard.mjs';

const KEYS = ['correctness', 'conventions', 'currentPractice', 'tests', 'dependencies'];
const row = (model, rubric) => ({ model, merged: 1, submitted: 1, mergeRate: 1, avgAttempts: 1, costPerMerged: 1, rubric });
const full = Object.fromEntries(KEYS.map((k) => [k, 4.5]));

test('one missing score is a dash right-aligned in its own column', () => {
  for (const [i, key] of KEYS.entries()) {
    const [, scored, missing] = renderScorecard([row('a', full), row('a', { ...full, [key]: null })]).split('\n');
    // The nth score in the row above, replaced by a dash under its last digit; nothing else moves.
    const cell = [...scored.matchAll(/4\.50/g)][i].index;
    assert.equal(missing, `${scored.slice(0, cell)}   –${scored.slice(cell + 4)}`, key);
  }
});

test('a model nobody reviewed has a dash in every score column and no trailing space', () => {
  const receipts = ['a', 'b'].map((work) => ({ work, attempts: 1, usage: { costUsd: 1 }, agent: { model: work } }));
  const rows = modelScorecard({ receipts, reviews: [{ work: 'a', rubric: { scores: full } }], pulls: [] });
  const [head, reviewed, unreviewed] = renderScorecard(rows).split('\n');
  assert.ok(unreviewed.endsWith('–     –         –      –     –'), unreviewed);
  assert.deepEqual([reviewed.length, unreviewed.length], [head.length, head.length]);
});
