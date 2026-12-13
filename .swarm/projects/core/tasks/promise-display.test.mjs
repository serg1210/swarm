import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dayText, marginText, promiseLine, keptText } from '../../../../site/promise.mjs';
import * as shared from '../../../../src/promise-line.mjs';
import { renderStats, statsHtml } from '../../../../src/stats.mjs';

test('the site module has no imports', () => {
  const src = fs.readFileSync(new URL('../../../../site/promise.mjs', import.meta.url), 'utf8');
  assert.ok(!/^\s*import\s/m.test(src));
});

test('Node and the browser share one implementation', () => {
  assert.equal(shared.promiseLine, promiseLine);
  assert.equal(shared.marginText, marginText);
  assert.equal(shared.dayText, dayText);
  assert.equal(shared.keptText, keptText);
});

test('dayText uses UTC', () => {
  assert.equal(dayText('2026-12-19T23:30:00Z'), 'Dec 19');
  assert.equal(dayText('2027-01-02T00:00:00Z'), 'Jan 2');
});

test('marginText', () => {
  assert.equal(marginText(0), 'on time');
  assert.equal(marginText(11.9), 'on time');
  assert.equal(marginText(-11), 'on time');
  assert.equal(marginText(12), '1 day early');
  assert.equal(marginText(96), '4 days early');
  assert.equal(marginText(-30), '1 day late');
  assert.equal(marginText(-60), '3 days late');
});

test('promiseLine before and after shipping', () => {
  const promiseAt = '2026-12-19T12:00:00Z';
  assert.equal(promiseLine({ promiseAt, likelyAt: '2026-12-15T12:00:00Z' }), 'Promised Dec 19 · likely Dec 15 (4 days early)');
  assert.equal(promiseLine({ promiseAt, likelyAt: '2026-12-21T12:00:00Z' }), 'Promised Dec 19 · likely Dec 21 (2 days late)');
  assert.equal(promiseLine({ promiseAt }), 'Promised Dec 19 · no pace yet');
  assert.equal(promiseLine({ promiseAt, likelyAt: '2026-12-01T00:00:00Z', shippedAt: '2026-12-14T12:00:00Z' }), 'Shipped Dec 14, 5 days early');
  assert.equal(promiseLine({ promiseAt, shippedAt: '2026-12-19T08:00:00Z' }), 'Shipped Dec 19, on time');
  assert.equal(promiseLine({}), null);
});

test('keptText', () => {
  assert.equal(keptText({ kept: 6, shipped: 7 }), 'promises kept: 6 of 7');
  assert.equal(keptText({ kept: 0, shipped: 0 }), null);
});

const stats = (milestone, extra = {}) => ({
  totals: { tasks: 3, workers: 2, costUsd: 1.5 },
  week: { tasks: 3 },
  projects: [{ id: 'core', name: 'Swarm core', done: 3, total: 6, fraction: 0.5, milestone, ...extra }],
  me: null,
  people: 2,
  models: [],
});

test('stats show the promise and the promises kept', () => {
  const milestone = { percent: 50, title: 'v1.0 Promises', eta: 'likely in about 4 days', benefit: 'Promises', promise: { promiseAt: '2026-12-19T12:00:00Z', likelyAt: '2026-12-15T12:00:00Z' } };
  const text = renderStats(stats(milestone, { promises: { kept: 6, shipped: 7 } }));
  assert.match(text, /^\s+Promised Dec 19 · likely Dec 15 \(4 days early\)$/m);
  assert.match(text, /^\s+promises kept: 6 of 7$/m);
  const html = statsHtml(stats(milestone, { promises: { kept: 6, shipped: 7 } }));
  assert.match(html, /<p class="m">Promised Dec 19 · likely Dec 15 \(4 days early\)<\/p>/);
  assert.match(html, /<p class="m">promises kept: 6 of 7<\/p>/);
});

test('stats without a promise are unchanged', () => {
  const milestone = { percent: 50, title: 'v1.0 Promises', eta: 'likely in about 4 days', benefit: 'Promises' };
  const text = renderStats(stats(milestone));
  assert.ok(!text.includes('Promised'));
  assert.ok(!text.includes('promises kept'));
});
