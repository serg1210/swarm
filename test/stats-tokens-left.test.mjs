import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = { totals: { tasks: 1, workers: 1, costUsd: 0 }, workers: [], byProject: {} };
const milestone = {
  id: 'two', title: 'v2', benefit: 'Lit streets', percent: 50, eta: 'likely in about 8 hours',
  forecast: { basis: ['4 tasks merged in the last 2 hours.'] },
};
const build = (effort, extra = {}) => buildStats({
  board, now,
  projects: [{ id: 'city', name: 'Open City', tasks: [{ state: 'done' }, { state: 'open' }], vision: 'A city.', milestone: { ...milestone, effort, ...extra } }],
});
const without = (text, line) => text.replace(line, '');

test('the line follows the estimate and the benefit, and every other line stays the same', () => {
  const text = renderStats(build({ tokens: 1_044_881, hours: 150 }));
  const line = `\n${' '.repeat('Open City'.length + 2)}About 1,040,000 tokens left to 100%`;
  assert.ok(text.includes(`At 100%: Lit streets${line}\n`));
  assert.equal(without(text, line), renderStats(build(undefined)));

  const html = statsHtml(build({ tokens: 1_044_881, hours: 150 }));
  const row = '\n<p class="m">About 1,040,000 tokens left to 100%</p>';
  assert.ok(html.includes(`At 100%: Lit streets</p>${row}\n<p class="m">4 tasks merged`));
  assert.equal(without(html, row), statsHtml(build(undefined)));
});

test('the line needs neither a pace nor a benefit', () => {
  const stats = build({ tokens: 113_000, hours: null }, { eta: null, benefit: undefined, forecast: null });
  assert.match(renderStats(stats), /^ +no pace yet\n +About 113,000 tokens left to 100%$/m);
  assert.ok(statsHtml(stats).includes('no pace yet</p>\n<p class="m">About 113,000 tokens left to 100%</p>'));
});

test('a figure that is not a positive number shows nothing', () => {
  for (const effort of [undefined, null, {}, { tokens: null }, { tokens: '5000' }, { tokens: 0 }, { tokens: -1 }, { tokens: NaN }, { tokens: Infinity }]) {
    assert.doesNotMatch(renderStats(build(effort)) + statsHtml(build(effort)), /tokens left/);
  }
});

test('the JSON keeps the exact figure and gains no field', () => {
  const [p] = build({ tokens: 1_044_881, hours: 150 }).projects;
  assert.deepEqual(p.milestone, { ...milestone, effort: { tokens: 1_044_881, hours: 150 } });
  assert.deepEqual(Object.keys(p), ['id', 'name', 'done', 'total', 'fraction', 'milestone', 'vision', 'pace']);
});
