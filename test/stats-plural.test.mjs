import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = (tasks, workers, week = tasks) => ({
  totals: { tasks, workers, costUsd: 0.5 }, workers: [],
  byProject: { core: { hours: { '2026-12-10T10': { tasks: week, costUsd: 0.5 } } } },
});

test('a first merge reads as one task by one worker in text and HTML', () => {
  const stats = buildStats({ board: board(1, 1), now });
  const text = renderStats(stats);
  assert.match(text, /^Swarm: 1 task merged by 1 worker, \$0\.50 donated$/m);
  assert.match(text, /^This week: 1 task merged$/m);
  assert.ok(statsHtml(stats).includes('<p class="muted">1 task merged by 1 worker, $0.50 donated. This week: 1 task merged.</p>'));
});

test('each count picks its own form', () => {
  const stats = buildStats({ board: board(3, 1, 1), now });
  const text = renderStats(stats);
  assert.match(text, /^Swarm: 3 tasks merged by 1 worker, \$0\.50 donated$/m);
  assert.match(text, /^This week: 1 task merged$/m);
  assert.ok(statsHtml(stats).includes('3 tasks merged by 1 worker, $0.50 donated. This week: 1 task merged.'));
});

test('zero and many stay plural', () => {
  const empty = buildStats({ board: { workers: [] }, now });
  assert.match(renderStats(empty), /^Swarm: 0 tasks merged by 0 workers, \$0\.00 donated\nThis week: 0 tasks merged$/m);
  assert.ok(statsHtml(empty).includes('0 tasks merged by 0 workers, $0.00 donated. This week: 0 tasks merged.'));
  const many = buildStats({ board: board(2, 3), now });
  assert.match(renderStats(many), /^Swarm: 2 tasks merged by 3 workers, \$0\.50 donated$/m);
  assert.ok(statsHtml(many).includes('2 tasks merged by 3 workers, $0.50 donated. This week: 2 tasks merged.'));
});

test('project lines keep their wording', () => {
  const projects = [{ id: 'core', name: 'Core', tasks: [{ state: 'done' }, { state: 'open' }] }];
  const stats = buildStats({ board: board(1, 1), projects, now });
  assert.ok(statsHtml(stats).includes('<span>1 of 2 tasks merged</span>'));
  assert.match(renderStats(stats), /^Core  .+  1\/2$/m);
});
