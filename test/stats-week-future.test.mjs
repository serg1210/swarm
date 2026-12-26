import test from 'node:test';
import assert from 'node:assert/strict';
import { leaderboard } from '../src/ledger.mjs';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';

const now = new Date('2026-12-10T12:30:00Z');
const week = (hours, at = now) => buildStats({ board: { byProject: { core: { hours } }, workers: [] }, now: at }).week.tasks;
const tasks = (n) => ({ tasks: n, costUsd: 0 });

test('a bucket counts from after the seven-day start up to and including now', () => {
  assert.equal(week({ '2026-12-10T12': tasks(1) }), 1, 'the current hour');
  assert.equal(week({ '2026-12-10T13': tasks(1) }), 0, 'the next hour');
  assert.equal(week({ '2027-12-10T12': tasks(1) }), 0, 'a year ahead');
  assert.equal(week({ '2026-12-03T13': tasks(1) }), 1, 'the first hour inside seven days');
  assert.equal(week({ '2026-12-03T12': tasks(1) }), 0, 'the hour that started before seven days ago');
  assert.equal(week({ 'not-a-date': tasks(1) }), 0, 'an unreadable hour');

  const hour = { '2026-12-10T12': tasks(1) };
  assert.equal(week(hour, new Date('2026-12-10T12:00:00Z')), 1, 'starts exactly now');
  assert.equal(week(hour, new Date('2026-12-10T11:59:59.999Z')), 0, 'starts one millisecond from now');
  assert.equal(week(hour, '2026-12-10T12:30:00Z'), 1, 'now may be a string, as before');
});

test('a receipt from a computer a year ahead stays in the totals but not in the week', () => {
  // leaderboard() keeps the hours after its own clock, so these receipts are dated from the real time.
  const today = new Date();
  const nextYear = new Date(today.getTime() + 365 * 86_400_000);
  const receipt = (task, ts) => ({ valid: true, kind: 'receipt', project: 'core', task, ts: ts.toISOString(), signer: { id: 'aaaa1111', handle: 'ada' }, usage: {} });
  const build = (...receipts) => buildStats({ board: leaderboard(receipts), now: today });

  const ahead = build(receipt('one', nextYear));
  assert.equal(ahead.totals.tasks, 1);
  assert.match(renderStats(ahead), /^This week: 0 tasks merged\nPace: No merges yet$/m, 'the two lines agree');
  assert.ok(statsHtml(ahead).includes('This week: 0 tasks merged.'));

  const both = build(receipt('one', nextYear), receipt('two', today));
  assert.equal(both.totals.tasks, 2);
  assert.equal(both.week.tasks, 1);
});
