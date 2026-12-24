import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeHistory } from '../../../../src/history.mjs';

const entry = (status, costUsd, task = 'core/a') => ({ repo: 'o/r', task, status, runner: 'claude', usage: { costUsd } });

test('held work submitted later counts its cost once', () => {
  const s = summarizeHistory([entry('held', 2), entry('submitted', 2)]);
  assert.equal(s.submitted, 1);
  assert.equal(s.costUsd, 2);
  assert.equal(s.byRunner.claude.costUsd, 2);
});

test('held work that was never submitted still counts', () => {
  assert.equal(summarizeHistory([entry('held', 2)]).costUsd, 2);
  assert.equal(summarizeHistory([entry('held', 2), entry('submitted', 3, 'core/b')]).costUsd, 5);
});

test('separate runs of one task each count', () => {
  const s = summarizeHistory([entry('failed', 1), entry('submitted', 2)]);
  assert.equal(s.costUsd, 3);
  assert.equal(s.failed, 1);
});
