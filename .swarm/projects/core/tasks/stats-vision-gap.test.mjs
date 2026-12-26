import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../../../../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = { totals: { tasks: 2, workers: 1, costUsd: 0 }, workers: [], byProject: {} };
const vision = 'Anyone can explore an open city that volunteers built.';
const base = { id: 'city', name: 'Open City', tasks: [{ state: 'done' }, { state: 'open' }], milestone: null };
const done = { id: 'one', title: 'v1', benefit: 'Streets you can walk', complete: true, percent: 100, tasks: [] };
const build = (extra) => buildStats({ board, projects: [{ ...base, ...extra }], now });

test('text and HTML show the vision and the tasks that serve no milestone', () => {
  const stats = build({ vision, milestones: [done], backlog: 42 });
  assert.equal(stats.projects[0].vision, vision, 'buildStats keeps the vision');
  assert.equal(stats.projects[0].backlog, 42, 'buildStats keeps the backlog');
  const text = renderStats(stats);
  assert.match(text, /^\s*Vision: Anyone can explore an open city that volunteers built\.$/m);
  assert.match(text, /^\s*42 unfinished tasks in no milestone$/m);
  const html = statsHtml(stats);
  assert.ok(html.includes(`Vision: ${vision}`));
  assert.ok(html.includes('42 unfinished tasks in no milestone'));
});

test('one task is singular, also while a milestone is under way', () => {
  const milestone = { id: 'two', title: 'v2', benefit: 'Cars you can drive', percent: 50, eta: 'likely in about 8 hours' };
  const stats = build({ vision, milestone, milestones: [done, { ...milestone, complete: false, tasks: [] }], backlog: 1 });
  const text = renderStats(stats);
  assert.match(text, /^\s*1 unfinished task in no milestone$/m);
  assert.match(text, /50% v2$/m);
  assert.match(text, /likely in about 8 hours\. At 100%: Cars you can drive$/m);
  assert.ok(statsHtml(stats).includes('1 unfinished task in no milestone'));
});

test('a line with nothing to say is left out', () => {
  const cases = [
    build({}),
    build({ vision: null, milestones: [], backlog: 1 }), // a project that does not use milestones
    build({ vision: '', milestones: [done], backlog: 0 }),
  ];
  for (const stats of cases) {
    for (const out of [renderStats(stats), statsHtml(stats)]) {
      assert.doesNotMatch(out, /Vision:|in no milestone|undefined|null/);
    }
    assert.match(renderStats(stats), /^Open City {2}\S+ {2}1\/2$/m);
  }
});

test('a vision stays one line of plain text and is escaped in HTML', () => {
  const stats = build({ vision: 'Build\nit \u001b[31mnow\u202e <b>&' });
  const text = renderStats(stats);
  assert.match(text, /^\s*Vision: Build it .*now/m);
  assert.doesNotMatch(text, /[\u001b\u202e]/);
  const html = statsHtml(stats);
  assert.ok(html.includes('&lt;b&gt;&amp;'));
  assert.ok(!html.includes('<b>'));
});
