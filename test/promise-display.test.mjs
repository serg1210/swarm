import test from 'node:test';
import assert from 'node:assert/strict';
import { dayText, marginText, promiseLine, keptText } from '../src/promise-line.mjs';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';
import { projectLayers } from '../site/project-list.mjs';

const promiseAt = '2026-12-19T12:00:00Z';
const promise = { promiseAt, likelyAt: '2027-01-21T00:00:00Z' };
const promises = { kept: 1, shipped: 2 };
const milestone = { id: 'v1', title: 'Game', tasks: [], done: 0, total: 1, percent: 0, promise };
const project = { name: 'Game', id: 'game', tasks: [], promises, merged: 0, open: 0 };
// The page shows versions once a project has tasks.
const listed = { ...project, tasks: [{ ref: 'game/a', title: 'A', state: 'o' }], open: 1 };

test('promises use UTC calendar days, symmetric rounding and no invented dates', () => {
  assert.equal(dayText('2027-01-01T02:00:00+03:00'), 'Dec 31');
  assert.equal(dayText('2026-02-30'), null);
  assert.equal(promiseLine({ promiseAt: 'broken' }), null);
  assert.equal(promiseLine({ promiseAt, likelyAt: 'soon' }), 'Promised Dec 19 · no pace yet');
  assert.equal(marginText(-12), '1 day late');
  assert.equal(marginText(36), '2 days early');
  assert.equal(keptText({ kept: 2, shipped: 1 }), null);
});

test('the live forecast replaces the snapshot estimate and is escaped in the version list', t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-14T12:00:00Z'));
  for (const forecast of [{ likely: 24, likelyText: 'in <1> day' }, { likely: null }]) {
    const current = { ...milestone, forecast };
    const html = projectLayers({ ...listed, current, milestones: [current] }, { active: 'Versions' });
    if (forecast.likely) assert.match(html, /All merged likely in &lt;1&gt; day, Promised Dec 19, likely Dec 15 \(4 days early\)/);
    else assert.match(html, /<span class="sub">Promised Dec 19, no pace yet<\/span>/);
    assert.doesNotMatch(html, /Jan 21|<1>|shipped| · /i);
  }
});

test('completed task receipts show the merge margin without implying public availability', () => {
  const ms = { ...milestone, complete: true, done: 1, promise: { ...promise, shippedAt: '2026-12-21T12:00:00Z' } };
  const html = projectLayers({ ...listed, milestones: [ms] }, { active: 'Versions' });
  assert.match(html, /Merged Dec 21, 2 days late/);
  assert.doesNotMatch(html, /Shipped|Available|Try it|likely/);
});

test('project promise totals survive stats generation, including after the final milestone', () => {
  for (const current of [milestone, null]) {
    const stats = buildStats({ board: { workers: [] }, projects: [{ ...project, milestone: current }] });
    assert.deepEqual(stats.projects[0].promises, promises);
    for (const text of [renderStats(stats), statsHtml(stats)]) {
      assert.match(text, /promises kept: 1 of 2/);
      assert.equal(text.includes('Promised Dec 19'), Boolean(current));
    }
  }
});
