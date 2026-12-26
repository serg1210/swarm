import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = { totals: { tasks: 1, workers: 1, costUsd: 0 }, workers: [], byProject: {} };
const base = { id: 'city', name: 'Open City', tasks: [{ state: 'done' }, { state: 'open' }] };
const milestones = [{ id: 'one', title: 'v1', complete: true, percent: 100, tasks: [] }];
const build = (extra) => buildStats({ board, projects: [{ ...base, ...extra }], now });

test('buildStats keeps the vision and backlog only when they say something', () => {
  const fields = (extra) => {
    const [p] = build(extra).projects;
    return { ...('vision' in p && { vision: p.vision }), ...('backlog' in p && { backlog: p.backlog }) };
  };
  assert.deepEqual(fields({ vision: 'A city.', milestones, backlog: 3 }), { vision: 'A city.', backlog: 3 });
  assert.deepEqual(fields({ vision: 'A city.', milestones: [], backlog: 3 }), { vision: 'A city.' });
  assert.deepEqual(fields({ vision: null, milestones, backlog: 0 }), {});
  assert.deepEqual(fields({}), {});
});

test('the new lines follow the existing ones, under their own project', () => {
  const plain = renderStats(build({ milestones })).split('\n');
  const lines = renderStats(build({ vision: 'A city.', milestones, backlog: 2 })).split('\n');
  const indent = ' '.repeat('Open City'.length + 2);
  assert.deepEqual(lines, [...plain, `${indent}Vision: A city.`, `${indent}2 unfinished tasks in no milestone`]);
  const html = statsHtml(build({ vision: 'A city.', milestones, backlog: 2 }));
  assert.ok(html.includes('\n<p class="m">Vision: A city.</p>\n<p class="m">2 unfinished tasks in no milestone</p></section>'));
});

test('a vision is one plain line, and one with nothing visible is left out', () => {
  const stats = build({ vision: ' Open\r\n\u2028streets\u200b for\u0007 all <i>& ' });
  assert.match(renderStats(stats), /^ +Vision: Open streets for all <i>&$/m);
  assert.ok(statsHtml(stats).includes('Vision: Open streets for all &lt;i&gt;&amp;</p>'));
  const blank = build({ vision: ' \n\u200b' });
  assert.doesNotMatch(renderStats(blank) + statsHtml(blank), /Vision:/);
});
