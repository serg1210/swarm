import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPreview, renderFirst } from '../../../../src/first.mjs';

test('offer the earliest future check-in, excluding submissions and outdated claims', () => {
  const date = mins => new Date(Date.now() + mins * 60000).toISOString();
  const earliest = date(30), later = date(55), retired = date(-1), pr = date(10);
  const row = (...claims) => ({ state: 'claimed', claims });
  const p = firstPreview([row({ exp: later }, { exp: retired }), row({ exp: earliest }, { exp: pr, submitted: true }, {}, { exp: 'bad' })]);
  assert.equal(p.task, null);
  assert.ok(p.reason.includes(earliest));
  for (const s of [later, retired, pr, '--start']) assert.ok(!renderFirst(p).includes(s));
  assert.match(p.reason, /check|estimate|may/i);
  assert.ok(!firstPreview([row({ exp: pr, submitted: true })]).reason.includes(pr));
});
