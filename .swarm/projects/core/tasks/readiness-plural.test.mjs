import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReadiness } from '../../../../src/readiness.mjs';

const result = (starters, reviewers) => ({ localPass: false, starters, reviewers, blockers: [], evidence: [] });
const summary = (r) => renderReadiness(r).split('\n')[1];

test('readiness counts one task and one reviewer in the singular', () => {
  assert.equal(summary(result(['core/a'], 1)), '1 eligible small task with 1 declared reviewer. Live availability unknown.');
  assert.equal(summary(result(['core/a', 'core/b'], 0)), '2 eligible small tasks with 0 declared reviewers. Live availability unknown.');
  assert.equal(summary(result([], 3)), '0 eligible small tasks with 3 declared reviewers. Live availability unknown.');
});
