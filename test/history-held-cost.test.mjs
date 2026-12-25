import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeHistory } from '../src/history.mjs';

const entry = (status, costUsd, extra = {}) => ({ repo: 'o/r', task: 'core/a', status, runner: 'claude', usage: { costUsd }, ...extra });

test('held work submitted later counts once in the total and in the runner row', () => {
  const s = summarizeHistory([entry('held', 2), entry('failed', 1, { task: 'core/b', runner: 'codex' }), entry('submitted', 2)]);
  assert.deepEqual(s, {
    submitted: 1, failed: 1, costUsd: 3,
    byRunner: { claude: { submitted: 1, failed: 0, costUsd: 2 }, codex: { submitted: 0, failed: 1, costUsd: 1 } },
  });
});

test('an estimated cost stays marked as estimated when held work is submitted', () => {
  const usage = { costUsd: 2, costEstimated: true };
  const s = summarizeHistory([entry('held', 2, { usage }), entry('submitted', 2, { usage })]);
  assert.deepEqual(s.byRunner.claude, { submitted: 1, failed: 0, costUsd: 2, costEstimated: true });
});

test('held work counts unless the same task in the same repository was submitted after it', () => {
  assert.equal(summarizeHistory([entry('held', 2)]).byRunner.claude.costUsd, 2);
  assert.equal(summarizeHistory([entry('held', 2), entry('submitted', 3, { task: 'core/b' })]).costUsd, 5);
  assert.equal(summarizeHistory([entry('held', 2), entry('submitted', 3, { repo: 'o/other' })]).costUsd, 5);
  assert.equal(summarizeHistory([entry('held', 2), entry('failed', 3)]).costUsd, 5);
  assert.equal(summarizeHistory([entry('submitted', 3), entry('held', 2)]).costUsd, 5);
  assert.equal(summarizeHistory([entry('held', 2), entry('submitted', 2), entry('held', 4)]).costUsd, 6);
});

test('separate runs of one task keep their costs', () => {
  assert.equal(summarizeHistory([entry('failed', 1), entry('submitted', 2)]).costUsd, 3);
  assert.equal(summarizeHistory([entry('submitted', 1), entry('submitted', 2)]).costUsd, 3);
});
