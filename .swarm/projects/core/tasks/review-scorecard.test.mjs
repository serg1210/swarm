import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRubric } from '../../../../src/review.mjs';
import { modelScorecard } from '../../../../src/scorecard.mjs';

const root = new URL('../../../../', import.meta.url);

test('rubric in the plain form', () => {
  const r = parseRubric('Looks fine.\n\n## Scores\ncorrectness: 5\nconventions: 4\ncurrent-practice: 3\ntests: 4\ndependencies: 5\nmerge-as-is: yes\n\nVERDICT: approve');
  assert.deepEqual(r, { scores: { correctness: 5, conventions: 4, currentPractice: 3, tests: 4, dependencies: 5 }, mergeAsIs: true });
});

test('rubric in looser forms, bad values become null', () => {
  const r = parseRubric('## Scores\n**Correctness**: 4\nConventions - 3/5\ncurrent-practice: 9\nTESTS: 2\nmerge-as-is: no');
  assert.deepEqual(r, { scores: { correctness: 4, conventions: 3, currentPractice: null, tests: 2, dependencies: null }, mergeAsIs: false });
  assert.equal(parseRubric('VERDICT: approve'), null);
  assert.equal(parseRubric(''), null);
});

const rc = (work, model, attempts, cost, viaReport = true) => ({
  task: `core/${work}`, work, attempts, usage: { costUsd: cost },
  agent: { runner: 'claude', model: viaReport ? 'ignored' : model },
  ...(viaReport ? { report: { model } } : {}),
});
const rubric = (n) => ({ scores: { correctness: n, conventions: n, currentPractice: n, tests: n, dependencies: n }, mergeAsIs: n >= 4 });

test('scorecard per model', () => {
  const receipts = [rc('a', 'opus', 1, 1), rc('b', 'opus', 2, 2), rc('c', 'opus', 1, 0.5), rc('d', 'sonnet', 1, 0.3, false), rc('e', 'sonnet', 3, 0.9, false)];
  const pulls = [
    { work: 'a', merged: true, closed: true }, { work: 'b', merged: true, closed: true }, { work: 'c', merged: false, closed: true },
    { work: 'd', merged: true, closed: true }, { work: 'e', merged: false, closed: false },
  ];
  const reviews = [{ work: 'a', verdict: 'approve', rubric: rubric(5) }, { work: 'b', verdict: 'approve', rubric: rubric(4) }, { work: 'c', verdict: 'reject', rubric: rubric(2) }, { work: 'd', verdict: 'approve', rubric: null }];
  const rows = modelScorecard({ receipts, reviews, pulls });
  assert.deepEqual(rows.map((r) => r.model), ['opus', 'sonnet']);
  const [opus, sonnet] = rows;
  assert.equal(opus.submitted, 3);
  assert.equal(opus.merged, 2);
  assert.equal(opus.rejected, 1);
  assert.ok(Math.abs(opus.mergeRate - 2 / 3) < 1e-9);
  assert.ok(Math.abs(opus.avgAttempts - 4 / 3) < 1e-9);
  assert.ok(Math.abs(opus.costPerMerged - 1.75) < 1e-9);
  assert.equal(opus.rubric.correctness, 3.67);
  assert.equal(sonnet.submitted, 2);
  assert.equal(sonnet.merged, 1);
  assert.equal(sonnet.rejected, 0);
  assert.equal(sonnet.rubric.correctness, null);
});

test('wired into stats', () => {
  assert.match(fs.readFileSync(new URL('src/cli.mjs', root), 'utf8'), /--models|models:/);
  assert.match(fs.readFileSync(new URL('src/mcp.mjs', root), 'utf8'), /models/);
});
