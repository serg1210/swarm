import test from 'node:test';
import assert from 'node:assert/strict';
import { inWords } from '../../../../site/forecast.mjs';

test('more than an hour is not "within the hour"', () => {
  assert.equal(inWords(1.2), 'in about 1 hour');
  assert.equal(inWords(1.45), 'in about 1 hour');
});

test('other forecasts keep their wording', () => {
  assert.equal(inWords(0), 'now');
  assert.equal(inWords(0.5), 'within the hour');
  assert.equal(inWords(1), 'within the hour');
  assert.equal(inWords(1.5), 'in about 2 hours');
  assert.equal(inWords(8), 'in about 8 hours');
  assert.equal(inWords(72), 'in about 3 days');
  assert.equal(inWords(null), null);
});
