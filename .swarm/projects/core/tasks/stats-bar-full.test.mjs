import test from 'node:test';
import assert from 'node:assert/strict';
import { bar } from '../../../../src/stats.mjs';

const count = (s, ch) => [...s].filter((c) => c === ch).length;

test('a bar is full only when the work is complete', () => {
  assert.equal(count(bar(0.98), '░'), 1, '98% must leave one empty cell');
  assert.equal(count(bar(0.999), '░'), 1, '99.9% must leave one empty cell');
  assert.equal(bar(1), '█'.repeat(20));
});

test('a bar is empty only when nothing is done', () => {
  assert.equal(count(bar(0.02), '█'), 1, '2% must fill one cell');
  assert.equal(bar(0), '░'.repeat(20));
});

test('ordinary fractions and widths are unchanged', () => {
  assert.equal(bar(0.5), '█'.repeat(10) + '░'.repeat(10));
  assert.equal(bar(0.75, 8), '██████░░');
  assert.equal(bar(NaN), '░'.repeat(20));
});
