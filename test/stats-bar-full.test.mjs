import test from 'node:test';
import assert from 'node:assert/strict';
import { bar, renderStats } from '../src/stats.mjs';

const count = (s, ch) => [...s].filter((c) => c === ch).length;

test('a nearly finished bar keeps one empty cell', () => {
  assert.equal(bar(0.98), '█'.repeat(19) + '░');
  assert.equal(bar(39 / 40), '█'.repeat(19) + '░');
  assert.equal(bar(0.9999, 8), '███████░');
  assert.equal(bar(1), '█'.repeat(20));
  assert.equal(bar(5), '█'.repeat(20));
});

test('a barely started bar fills one cell', () => {
  assert.equal(bar(1 / 50), '█' + '░'.repeat(19));
  assert.equal(bar(0.001, 8), '█░░░░░░░');
  assert.equal(bar(0), '░'.repeat(20));
  assert.equal(bar(-1), '░'.repeat(20));
  assert.equal(bar(NaN), '░'.repeat(20));
  assert.equal(bar(undefined), '░'.repeat(20));
});

test('ordinary fractions and widths are unchanged', () => {
  assert.equal(bar(0.5), '█'.repeat(10) + '░'.repeat(10));
  assert.equal(bar(0.75, 8), '██████░░');
  assert.equal(bar(0.5, 0), '');
  for (let i = 1; i < 100; i++) {
    const s = bar(i / 100);
    assert.equal(s.length, 20);
    assert.ok(count(s, '█') >= 1 && count(s, '░') >= 1, `${i}% must be neither full nor empty`);
  }
});

test('swarm stats does not draw a finished bar for 39/40', () => {
  const text = renderStats({
    totals: { tasks: 39, workers: 1, costUsd: 0 },
    week: { tasks: 0 },
    projects: [{ name: 'core', fraction: 39 / 40, done: 39, total: 40 }],
  });
  assert.match(text, new RegExp(`${'█'.repeat(19)}░  39/40`));
});
