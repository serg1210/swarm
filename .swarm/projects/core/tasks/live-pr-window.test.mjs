import test from 'node:test';
import assert from 'node:assert/strict';
import * as activity from '../../../../site/target-activity.mjs';

test('one opening and one merge per project PR in the trailing day', () => {
  assert.equal(typeof activity.recentActivity, 'function');
  const now = Date.UTC(2027, 0, 1), day = 86400000;
  const project = { repo: 'Org/App', project: 'core' };
  const row = (pr, kind, age, extra = {}) => Object.freeze({ pr, kind, t: new Date(now - age).toISOString(),
    repo: 'org/app', ref: 'core/demo', ...extra });
  const rows = [row(1, 'merged', 500), row(1, 'submitted', 900), row(1, 'opened', 900), row(1, 'merged', 500),
    row(2, 'opened', day), row(2, 'merged', day - 1), row(3, 'submitted', 0), row(6, 'merged', -1),
    row(4, 'merged', 10, { repo: 'another/app' }), row(7, 'merged', 1, { ref: 'core2/demo' }),
    row(6, 'report', 1), row(0, 'merged', 1), row('8', 'opened', 2), row(9, 'opened', 8, { t: 'invalid' }), null];
  const empty = { opened: 0, merged: 0, latestMerge: null };
  for (const sample of [rows, [...rows].reverse()]) {
    assert.deepEqual(activity.recentActivity(project, Object.freeze(sample), now),
      { opened: 2, merged: 2, latestMerge: { pr: 1, t: rows[0].t } });
  }
  assert.deepEqual(activity.recentActivity(project, [], now), empty);
  assert.deepEqual(activity.recentActivity(project, null, now), empty);
});
