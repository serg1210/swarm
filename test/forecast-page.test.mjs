import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast } from '../site/forecast.mjs';
import { liveProject, projectCard, projectLayers } from '../site/cards.mjs';

const now = Date.parse('2026-12-12T12:00:00Z');
const ago = (hours) => new Date(now - hours * 3600000).toISOString();
const task = (id, size = 'S', state = 'open') => ({ ref: 'core/' + id, title: id, state, size });
const version = (title, tasks) => ({ title, tasks, forecast: { likely: 99, likelyText: 'stale' } });
const render = (p, board = {}) => ({ ...p, ...liveProject(p, { forecast, now, ...board }) });
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the live board uses one completion per task, preferring the confirmed GitHub merge time', () => {
  const done = task('done', 'L', 'done');
  const current = task('current');
  const next = task('next');
  const p = {
    id: 'core', tasks: [done, current, next], milestones: [version('One', [done, current]), version('Two', [next])],
    history: [
      { ref: done.ref, size: done.size, mergedAt: ago(180) },
      { ref: done.ref, size: done.size, mergedAt: ago(179) },
      { ref: 'other/task', mergedAt: ago(1) },
      { ref: 'core/bad', mergedAt: 'invalid' },
      { ref: next.ref, mergedAt: ago(-1) },
    ],
  };
  const initial = render(p);
  assert.equal(initial.current.percent, 75);
  assert.deepEqual(initial.current.forecast, forecast({ tasks: [current], history: p.history.slice(0, 1), now }));
  const refreshed = render(p, { pulls: [
    { ref: done.ref, merged: ago(0.1) }, { ref: done.ref, merged: ago(1) },
    { ref: current.ref, merged: ago(0.5) }, { ref: next.ref, merged: ago(-1) },
    { ref: 'core/unknown', merged: ago(1) },
  ] });
  assert.equal(refreshed.current.title, 'Two');
  assert.equal(refreshed.milestones[0].forecast.likely, 0);
  assert.deepEqual(refreshed.current.forecast, forecast({ tasks: [next], history: [
    { ref: done.ref, size: 'L', mergedAt: ago(1) }, { ref: current.ref, size: 'S', mergedAt: ago(0.5) },
  ], now }));
  assert.ok(refreshed.forecast.likely < initial.forecast.likely);
  assert.equal(p.milestones[0].forecast.likelyText, 'stale', 'refresh leaves the snapshot untouched');
});

test('review and claim times reach the estimator, earlier work carries forward and shipped versions stay shipped', () => {
  const [a, b, c, d, e] = [task('a', 'L'), task('b', 'M'), task('c'), task('d'), task('e', 'L', 'done')];
  const history = [{ ref: e.ref, size: e.size, mergedAt: ago(4) }];
  const p = render({
    id: 'core', history, tasks: [a, b, c, d, e, task('blocked', 'S', 'blocked')],
    milestones: [version('One', [a, b]), version('Shipped early', [e]), version('Three', [b, c, e])],
  }, {
    pulls: [{ ref: a.ref, created: ago(3) }],
    working: new Map([[b.ref, { t: ago(0.5) }]]),
  });
  const active = [{ ...a, state: 'review', since: ago(3) }, { ...b, state: 'working', since: ago(0.5) }];
  const estimate = (tasks) => forecast({ tasks, history, now });
  assert.deepEqual(p.current.forecast, estimate(active));
  assert.deepEqual(p.milestones[1].forecast, estimate([]));
  assert.equal(p.milestones[2].percent, 50);
  assert.deepEqual(p.milestones[2].forecast, estimate([...active, c]));
  assert.deepEqual(p.forecast, estimate([...active, c, d]));
  for (const html of [projectCard(p), projectLayers(p, { open: 'versions' })]) {
    const line = text(html);
    assert.ok(line.includes('likely ' + p.current.forecast.likelyText));
    assert.ok(line.includes('85% ' + p.current.forecast.conservativeText));
    assert.ok(line.includes(p.current.forecast.basis[0]));
    assert.doesNotMatch(line, /stale/);
  }
  assert.ok(text(projectCard(p)).includes('Whole project, likely ' + p.forecast.likelyText));
});

test('older snapshots use recent receipts for this project and cold starts explain the missing estimate', () => {
  const task1 = task('a', 'M');
  const task2 = task('b', 'L', 'done');
  const p = { id: 'core', tasks: [task1, task2], milestones: [version('One', [task1])] };
  const receipts = new Map([['other/a', { task: 'other/a', ts: ago(0.5) }]]);
  const cold = render(p, { receipts });
  for (const html of [projectCard(cold), projectLayers(cold)]) {
    assert.match(text(html), /no pace yet/);
    assert.ok(text(html).includes(cold.current.forecast.basis[0]));
    assert.doesNotMatch(text(html), /ready now|likely null|85%|stale/);
  }
  receipts.set(task2.ref, { task: task2.ref, ts: ago(6) });
  const legacy = render({ ...p, milestones: [] }, { receipts });
  assert.deepEqual(legacy.forecast, forecast({ tasks: [task1], history: [{ ref: task2.ref, size: 'L', mergedAt: ago(6) }], now }));
  assert.ok(text(projectCard(legacy)).includes(legacy.forecast.basis[0]));
  assert.equal(legacy.backlog, 1);
  const done = render({ ...p, milestones: [] }, { receipts, pulls: [{ ref: task1.ref, merged: ago(1) }] });
  assert.equal(done.backlog, 0);
  assert.equal(done.forecast.likely, 0);
});

test('cards and versions escape forecast text and only show the first reason', () => {
  const a = task('a');
  const result = { likely: 2, conservative: 3, likelyText: '<b>2h</b>', conservativeText: '<i>3h</i>', basis: ['<img src=x>', 'second reason'] };
  const p = render({ id: 'core', tasks: [a], milestones: [version('One', [a])] }, { forecast: () => result });
  for (const html of [projectCard(p), projectLayers(p)]) {
    assert.match(html, /&lt;img src=x&gt;/);
    assert.doesNotMatch(html, /<img|<b>2h|<i>3h|second reason/);
  }
});
