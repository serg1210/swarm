import test from 'node:test';
import assert from 'node:assert/strict';
import { ago } from '../site/pace.mjs';

// The page refreshes every <time data-ago> with this expression (site/index.html).
const minutesSince = (t, now) => Math.floor((now - Date.parse(t)) / 60000);

test('an unreadable timestamp shows no time', () => {
  const now = Date.parse('2026-07-01T12:00:00Z');
  for (const t of ['', 'not a date', 'undefined', '2026-13-45T00:00:00Z']) {
    assert.equal(ago(minutesSince(t, now)), null, t);
  }
  assert.equal(ago(minutesSince('2026-07-01T11:55:00Z', now)), '5 min ago');
});

test('only finite numbers give a time', () => {
  for (const v of [NaN, Infinity, -Infinity, null, undefined]) assert.equal(ago(v), null, String(v));
});

test('valid minutes keep their wording at each boundary', () => {
  // A clock slightly behind GitHub gives a negative age.
  assert.equal(ago(-3), 'just now');
  assert.equal(ago(0), 'just now');
  assert.equal(ago(1), '1 min ago');
  assert.equal(ago(59), '59 min ago');
  assert.equal(ago(60), '1 h ago');
  assert.equal(ago(48 * 60 - 1), '47 h ago');
  assert.equal(ago(48 * 60), '2 days ago');
});
