import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRubric, rubricLine, reviewPrompt, reviewNotes } from '../src/review.mjs';
import { modelScorecard, renderScorecard } from '../src/scorecard.mjs';
import { ledgerScorecard } from '../src/cli.mjs';

test('the review prompt asks for the scores', () => {
  const p = reviewPrompt({ task: { ref: 'core/x', title: 'X', body: 'Do x.' }, diffText: '' });
  for (const name of ['## Scores', 'correctness:', 'conventions:', 'current-practice:', 'tests:', 'dependencies:', 'merge-as-is: yes|no']) assert.ok(p.includes(name), name);
});

test('parseRubric: bold separators, list bullets, zero and missing merge line', () => {
  const r = parseRubric('- **correctness:** 5\n* current practice = 4/5\ntests: 0\n');
  assert.deepEqual(r, { scores: { correctness: 5, conventions: null, currentPractice: 4, tests: null, dependencies: null }, mergeAsIs: null });
  assert.equal(parseRubric('merge-as-is: yes'), null);
});

test('rubricLine shows every score on one line', () => {
  const line = rubricLine({ scores: { correctness: 5, conventions: 4, currentPractice: null, tests: 3, dependencies: 5 }, mergeAsIs: true });
  assert.equal(line, 'Scores: correctness 5/5, conventions 4/5, current practice –, tests 3/5, dependencies 5/5, merge as is: yes');
  assert.equal(rubricLine(null), '');
});

test('scorecard: unmerged models sort by merge rate, no merges means no cost per merge', () => {
  const rows = modelScorecard({
    receipts: [
      { work: 'a', attempts: 1, usage: { costUsd: 1 }, agent: { model: 'x' } },
      { work: 'b', attempts: 1, usage: { costUsd: 1 }, agent: { model: 'y' } },
    ],
    reviews: [],
    pulls: [{ work: 'a', merged: false, closed: true }],
  });
  assert.deepEqual(rows.map((r) => [r.model, r.merged, r.rejected, r.costPerMerged]), [['x', 0, 1, null], ['y', 0, 0, null]]);
  assert.match(renderScorecard(rows), /^model/);
  assert.equal(renderScorecard([]), 'No submissions with a known model yet.');
});

test('ledger scorecard counts valid merged receipts', () => {
  const rows = ledgerScorecard([
    { kind: 'receipt', valid: true, work: 'a', attempts: 2, usage: { costUsd: 1.5 }, agent: { model: 'm' } },
    { kind: 'receipt', valid: false, work: 'b', attempts: 1, usage: { costUsd: 9 }, agent: { model: 'm' } },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].merged, 1);
  // The ledger has merged receipts only, so it cannot claim a merge rate.
  assert.equal(rows[0].mergeRate, null);
  assert.equal(rows[0].submitted, null);
  assert.match(renderScorecard(rows), /1\/\?\s+–/);
  assert.equal(rows[0].costPerMerged, 1.5);
});

test('a model name from a receipt cannot carry terminal control codes', async () => {
  const { modelScorecard } = await import('../src/scorecard.mjs');
  const rows = modelScorecard({ receipts: [{ task: 'core/x', agent: { model: 'evil\u001b[2Jmodel' } }] });
  assert.ok(rows.every((r) => !/[\u0000-\u001f\u007f]/.test(r.model)), JSON.stringify(rows));
});

test('review notes leave out the verdict and the scores the comment already shows', () => {
  const summary = 'Looks right.\n## Scores\n- **Correctness**: 4/5\nTests: 3\nDependencies: 5/5.\nMerge as is: yes\nVERDICT: approve\nOne nit in the docs.\nTests: 3 new cases cover the parser.';
  assert.equal(reviewNotes(summary), 'Looks right.\nOne nit in the docs.\nTests: 3 new cases cover the parser.');
  assert.equal(parseRubric(summary).scores.tests, 3);
  assert.equal(parseRubric(summary).scores.dependencies, 5);
  assert.equal(parseRubric('Tests: 3 new cases cover the parser.'), null);
  assert.equal(parseRubric('Correctness: 4 but the bug on line 42'), null);
  assert.equal(reviewNotes('Correctness: 4 but the bug on line 42'), 'Correctness: 4 but the bug on line 42');
  assert.equal(parseRubric('conventions: 4 (fits the style)').scores.conventions, 4);
});

test('an older receipt with a cloud model id is shown without the account number', () => {
  const rows = modelScorecard({ receipts: [{ work: 'a', agent: { model: 'arn:aws:bedrock:us-east-1:123456789012:inference-profile/claude-opus-5-5' } }] });
  assert.equal(rows[0].model, 'claude-opus-5-5');
});
