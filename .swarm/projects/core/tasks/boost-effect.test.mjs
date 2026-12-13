import test from 'node:test';
import assert from 'node:assert/strict';
import { boostEffect } from '../../../../src/boost.mjs';
import { nextOffers } from '../../../../src/offers.mjs';
import { forecast } from '../../../../site/forecast.mjs';

const now = new Date('2026-12-12T12:00:00Z');
const history = Array.from({ length: 6 }, (_, i) => ({ ref: `core/h${i}`, size: 'S', mergedAt: new Date(now.getTime() - (i + 1) * 3 * 3_600_000).toISOString() }));
const tasks = [
  { ref: 'core/l', size: 'L', state: 'open' },
  { ref: 'core/s1', size: 'S', state: 'open' },
  { ref: 'core/m', size: 'M', state: 'open' },
  { ref: 'core/s2', size: 'S', state: 'review' },
];

test('a boost removes the smallest open tasks it can pay for', () => {
  const before = forecast({ tasks, history, now }).likely;
  const e = boostEffect({ tasks, history, now, usd: 3, usdPerUnit: 1 });
  const after = forecast({ tasks: [tasks[0], tasks[3]], history, now }).likely;
  assert.equal(e.beforeHours, before);
  assert.equal(e.afterHours, after);
  assert.equal(e.savedHours, before - after);
  assert.ok(e.savedHours > 0);
});

test('tasks in review stay, and nothing is bought without money', () => {
  const all = boostEffect({ tasks, history, now, usd: 1000, usdPerUnit: 1 });
  assert.equal(all.afterHours, forecast({ tasks: [tasks[3]], history, now }).likely);
  for (const usd of [0, -5, NaN]) assert.equal(boostEffect({ tasks, history, now, usd, usdPerUnit: 1 }).savedHours, 0);
  assert.equal(boostEffect({ tasks, history, now, usd: 20, usdPerUnit: 0 }).savedHours, 0);
  const done = boostEffect({ tasks: tasks.slice(0, 3), history, now, usd: 1000, usdPerUnit: 1 });
  assert.equal(done.afterHours, 0);
});

test('no pace means no effect', () => {
  assert.deepEqual(boostEffect({ tasks, history: [], now, usd: 20, usdPerUnit: 1 }), { beforeHours: null, afterHours: null, savedHours: null });
});

test('boost choices say how much sooner', () => {
  const briefing = { quota: { go: true }, next: { task: 'core/x', title: 'X', project: 'serg1210/swarm#core', projectName: 'Swarm core' }, projects: [] };
  const boost = nextOffers({ briefing, boostEffects: { 5: 0.2, 20: 1, 50: 40 } }).find((o) => o.kind === 'boost');
  const [five, twenty, fifty, unlimited] = boost.choices;
  assert.equal(five.detail, undefined);
  assert.equal(twenty.detail, 'likely about 1 hour sooner');
  assert.equal(fifty.detail, 'likely about 2 days sooner');
  assert.equal(unlimited.label, 'No limit');
  const plain = nextOffers({ briefing }).find((o) => o.kind === 'boost');
  assert.equal(plain.choices[0].detail, undefined);
});
