import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../../../../src/stats.mjs';

const now = new Date('2026-12-10T12:30:00Z');
const stats = (hours, more = {}) => buildStats({
  board: { totals: { tasks: 9, workers: 2, costUsd: 0 }, workers: [], byProject: { core: { hours } , ...more } }, now,
});
const bucket = (tasks) => ({ tasks, costUsd: 0 });

test('work dated in the future is not part of this week', () => {
  const only = stats({ '2027-12-10T09': bucket(1) });
  assert.equal(only.week.tasks, 0);
  assert.match(renderStats(only), /^This week: 0 tasks merged$/m);
  assert.ok(statsHtml(only).includes('This week: 0 tasks merged.'));

  const mixed = stats(
    { '2026-12-09T08': bucket(2), '2026-12-10T13': bucket(4), '2026-12-11T00': bucket(8) },
    { gtm: { hours: { '2026-12-08T01': bucket(1), '2027-01-01T00': bucket(16) } } },
  );
  assert.equal(mixed.week.tasks, 3, 'only the two past buckets count');
});

test('the current hour, the seven-day start and the totals stay as they were', () => {
  const s = stats({ '2026-12-10T12': bucket(3), '2026-12-03T13': bucket(2), '2026-12-03T12': bucket(5) });
  assert.equal(s.week.tasks, 5);
  assert.equal(s.totals.tasks, 9);
  const onTheHour = buildStats({ board: { byProject: { core: { hours: { '2026-12-10T12': bucket(1) } } } , workers: [] }, now: new Date('2026-12-10T12:00:00Z') });
  assert.equal(onTheHour.week.tasks, 1, 'a bucket that starts exactly now counts');
});
