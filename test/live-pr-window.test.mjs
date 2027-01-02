import test from 'node:test';
import assert from 'node:assert/strict';
import { recentActivity } from '../site/target-activity.mjs';

const project = { repo: 'Org/App', project: 'core' };
const now = Date.UTC(2027, 0, 1);
const empty = { opened: 0, merged: 0, latestMerge: null };
const event = (kind, pr, age = 0, extra = {}) => Object.freeze({
  repo: 'org/app', ref: 'core/demo', kind, pr, t: new Date(now - age).toISOString(), ...extra
});

test('counts each PR once per action and keeps its newest merge in either order', () => {
  const latest = event('merged', 7, 10);
  const rows = Object.freeze([
    event('submitted', 7, 100), event('opened', 7, 90, { repo: 'Org/App' }),
    event('merged', 7, 50), latest, event('merged', 8, 30)
  ]);
  const expected = { opened: 1, merged: 2, latestMerge: { pr: 7, t: latest.t } };
  assert.deepEqual(recentActivity(project, rows, now), expected);
  assert.deepEqual(recentActivity(project, [...rows].reverse(), now), expected);
});

test('includes now and excludes the exact start of the trailing day', () => {
  const rows = [event('submitted', 1), event('opened', 2, 86399999),
    event('merged', 3, 86400000), event('merged', 4, -1)];
  assert.deepEqual(recentActivity(project, rows, now), { ...empty, opened: 2 });
});

test('ignores unrelated activity and malformed records or inputs', () => {
  const rows = [null, event('report', 1), event('claimed', 2), event('direct', 3),
    event('merged', 4, 0, { repo: 'other/app' }), event('opened', 5, 0, { ref: 'other/demo' }),
    event('merged', 6, 0, { ref: 'core/a/b' }), event('merged', 7, 0, { t: 'invalid' }),
    ...[undefined, '8', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1].map(pr => event('merged', pr))];
  assert.deepEqual(recentActivity(project, rows, now), empty);
  assert.deepEqual(recentActivity(project, null, now), empty);
  assert.deepEqual(recentActivity(null, [event('opened', 1)], now), empty);
  assert.deepEqual(recentActivity(project, [event('opened', 1)], String(now)), empty);
});
