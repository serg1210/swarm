import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, inWords } from '../site/forecast.mjs';

test('the wording changes just after 1 hour and at 1.5 hours', () => {
  for (const [hours, text] of [
    [0.01, 'within the hour'], [1, 'within the hour'],
    [1.001, 'in about 1 hour'], [80 / 60, 'in about 1 hour'], [1.499, 'in about 1 hour'],
    [1.5, 'in about 2 hours'], [2, 'in about 2 hours'],
  ]) assert.equal(inWords(hours), text, `${hours}h`);
});

test('now, days, weeks and a missing value keep their wording', () => {
  for (const [hours, text] of [
    [-1, 'now'], [0, 'now'], [35, 'in about 35 hours'], [36, 'in about 2 days'],
    [20 * 24, 'in about 20 days'], [21 * 24, 'in about 3 weeks'], [null, null], [undefined, null],
  ]) assert.equal(inWords(hours), text, `${hours}h`);
});

test('a version forecast between 1 and 1.5 hours says about 1 hour', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const history = Array.from({ length: 6 }, (_, i) => ({ ref: `core/h${i}`, size: 'S', mergedAt: new Date(now - (i + 1) * 600_000).toISOString() }));
  const f = forecast({ tasks: [{ ref: 'core/a', size: 'S', state: 'open' }], history, now });
  assert.ok(f.likely > 1 && f.likely < 1.5, `likely ${f.likely}h`);
  assert.equal(f.likelyText, 'in about 1 hour');
});
