import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryState } from '../../../../src/delivery.mjs';

const url = 'https://demo.example/app', evaluator = 'Reviewer', build = 'v1';
const scenarios = ['Open the page', 'Choose a project', 'Read the result'];
const expiresAt = '2026-12-14T12:00:00Z';
const before = new Date('2026-12-14T11:59:59Z'), after = new Date(expiresAt);
const results = (...passed) => scenarios.map((scenario, i) => ({ scenario, build, passed: passed[i] }));
const finished = { complete: true, tasks: [{ ref: 'demo/one' }] };

const state = ({ passed = [true, true, true], milestone = finished, now, ...delivery }) => deliveryState({
  id: 'v1', benefit: 'Follow one contribution', tasks: ['one'],
  delivery: {
    audience: 'Volunteers', evaluator, url, scenarios,
    openedAt: '2026-12-10T12:00:00Z', targetAt: '2026-12-12T12:00:00Z',
    verification: { url, evaluator, build, verifiedAt: '2026-12-13T12:00:00Z', expiresAt, evidence: 'https://demo.example/report', results: results(...passed) },
    ...delivery,
  },
}, milestone, now);

test('an expired evaluation that never passed stays pending', () => {
  for (const now of [before, after]) {
    assert.equal(state({ passed: [true, false, true], now }).state, 'pending', `one failed scenario at ${now.toISOString()}`);
  }
});

test('an expired evaluation of an unfinished milestone stays pending', () => {
  for (const now of [before, after]) {
    assert.equal(state({ milestone: { ...finished, complete: false }, now }).state, 'pending');
    assert.equal(state({ milestone: { ...finished, tasks: [] }, now }).state, 'pending');
  }
});

test('a release that was available is withdrawn at its expiry', () => {
  const live = state({ now: before });
  assert.equal(live.state, 'available');
  assert.equal(live.url, url);
  const expired = state({ now: after });
  assert.equal(expired.state, 'withdrawn');
  assert.equal(expired.url, undefined);
});

test('an explicit withdrawal always wins', () => {
  assert.equal(state({ withdrawn: true, now: before }).state, 'withdrawn');
  assert.equal(state({ withdrawn: true, passed: [false, false, false], now: after }).state, 'withdrawn');
  assert.equal(state({ withdrawn: true, verification: undefined, now: before }).state, 'withdrawn');
});
