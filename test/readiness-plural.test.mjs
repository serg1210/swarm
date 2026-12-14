import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReadiness } from '../src/readiness.mjs';

const result = (starters, reviewers) => ({ localPass: false, starters, reviewers, blockers: ['Fix it.'], evidence: ['Ask.'] });
const summary = (r) => renderReadiness(r).split('\n')[1];

test('readiness summary uses the singular only for a count of exactly one', () => {
  assert.equal(summary(result(['core/a'], 1)), '1 eligible small task with 1 declared reviewer. Live availability unknown.');
  assert.equal(summary(result(['core/a'], 2)), '1 eligible small task with 2 declared reviewers. Live availability unknown.');
  assert.equal(summary(result(['core/a', 'core/b'], 1)), '2 eligible small tasks with 1 declared reviewer. Live availability unknown.');
  assert.equal(summary(result([], 0)), '0 eligible small tasks with 0 declared reviewers. Live availability unknown.');
});

test('readiness keeps the other report lines unchanged', () => {
  assert.equal(renderReadiness(result(['core/a'], 1)), [
    'Local checks incomplete.',
    '1 eligible small task with 1 declared reviewer. Live availability unknown.',
    '  core/a',
    '- Fix it.',
    'Before public listing',
    '- Ask.',
  ].join('\n'));
});
