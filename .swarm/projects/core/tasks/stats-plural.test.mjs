import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../../../../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = (tasks, workers) => ({
  totals: { tasks, workers, costUsd: 0.5 }, workers: [],
  byProject: { core: { hours: { '2026-12-10T10': { tasks, costUsd: 0.5 } } } },
});

test('one task and one worker are singular in text and HTML', () => {
  const stats = buildStats({ board: board(1, 1), now });
  const text = renderStats(stats);
  assert.match(text, /^Swarm: 1 task merged by 1 worker, \$0\.50 donated$/m);
  assert.match(text, /^This week: 1 task merged$/m);
  const html = statsHtml(stats);
  assert.ok(html.includes('1 task merged by 1 worker, $0.50 donated. This week: 1 task merged.'), 'HTML summary');
});

test('other counts stay plural', () => {
  const text = renderStats(buildStats({ board: board(2, 3), now }));
  assert.match(text, /^Swarm: 2 tasks merged by 3 workers, \$0\.50 donated$/m);
  assert.match(text, /^This week: 2 tasks merged$/m);
});
