import test from 'node:test';
import assert from 'node:assert/strict';
import { boostEffect, medianUnitCost } from '../src/boost.mjs';
import { buildBriefing } from '../src/briefing.mjs';
import { nextOffers } from '../src/offers.mjs';
import { forecast } from '../src/forecast.mjs';

const now = new Date('2026-12-13T00:00:00Z');
const history = [{ ref: 'core/last', size: 'S', mergedAt: '2026-12-12T22:00:00Z' }];
const task = (id, size, state = 'open') => ({ ref: 'core/' + id, project: 'core', title: id, size, state });

test('project cost is the median measured dollars per size unit', () => {
  const project = { id: 'core', tasks: ['S', 'M', 'L'].map((size) => ({ id: size, size })) };
  const receipt = (task, costUsd, extra = {}) => ({
    task, project: 'core', kind: 'receipt', valid: true, ts: history[0].mergedAt, usage: { costUsd }, ...extra,
  });
  const ignored = [
    receipt('S', 100, { valid: false }), receipt('M', 100, { project: 'other' }),
    receipt('S', 100, { ts: '2026-12-14' }), receipt('S', 0), receipt('unknown', 3),
    receipt('S', 100, { usage: { costUsd: 100, costEstimated: true } }),
  ];
  assert.equal(medianUnitCost(project, ignored, now), null);
  const rows = [...ignored, receipt('L', 6), receipt('S', 4)];
  assert.equal(medianUnitCost(project, rows, now), 3);
  assert.equal(medianUnitCost(project, [...rows, receipt('M', 70)], now), 4);
});

test('a boost buys whole open tasks in size order and preserves other work', () => {
  const tasks = Object.freeze([task('large', 'L'), task('started', 'M', 'working'), task('small', 'S'),
    task('pending', 'S', 'review'), task('medium', 'M')]);
  const input = { tasks, history, now, usd: 0.3, usdPerUnit: 0.1 };
  const result = boostEffect(input);
  const after = forecast({ tasks: [tasks[0], tasks[1], tasks[3]], history, now });
  assert.equal(result.beforeHours, forecast(input).likely);
  assert.equal(result.afterHours, after.likely);
  assert.equal(result.savedHours, result.beforeHours - after.likely);
  for (const value of ['1', 0, -1, Infinity, NaN]) {
    assert.equal(boostEffect({ ...input, usd: value }).savedHours, 0);
    assert.equal(boostEffect({ ...input, usdPerUnit: value }).savedHours, 0);
  }
  assert.equal(boostEffect({ ...input, history: [] }).savedHours, null);
  assert.equal(boostEffect({ ...input, tasks: [tasks[0]] }).afterHours, 0);
});

test('briefing prices only the current version and excludes unavailable work', () => {
  const id = 'acme/repo#core';
  const current = [task('available', 'M'), task('blocked', 'S'), task('done', 'S', 'done')];
  const b = buildBriefing({
    now, chosen: [id],
    tasksByRepo: { 'acme/repo': [current[0], task('blocked', 'S', 'stuck'), task('later', 'S')] },
    boostInputs: { [id]: { milestone: 'v1', tasks: current, history, usdPerUnit: 5 } },
  });
  const choices = b.after.find((o) => o.kind === 'boost').choices;
  assert.equal(choices[0].detail, undefined);
  assert.match(choices[1].detail, /sooner$/);
  assert.equal(choices[1].action.args.milestone, 'v1');
  assert.equal(b.boostEffects[20], b.boostEffects[50]);
  const before = forecast({ tasks: current.slice(0, 2), history, now }).likely;
  const after = forecast({ tasks: [current[1]], history, now }).likely;
  assert.equal(b.boostEffects[20], before - after);
});

test('boost labels use the threshold before rounding and leave unlimited alone', () => {
  const briefing = { next: { project: 'org/repo#core', projectName: 'Core' } };
  const choices = nextOffers({ briefing, boostEffects: { 5: 0.5, 20: 35.6, 50: 36 } })[0].choices;
  assert.deepEqual(choices.map((choice) => choice.detail), [
    'likely about 1 hour sooner', 'likely about 36 hours sooner', 'likely about 2 days sooner', 'runs until your plan stops it',
  ]);
});
