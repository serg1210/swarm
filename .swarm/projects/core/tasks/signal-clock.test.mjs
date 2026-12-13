import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClaims } from '../../../../site/live.mjs';

test('a later release or submission only clears the task once its time arrives', () => {
  const now = Date.UTC(2026, 11, 12);
  const claim = { ref: 'core/doc', kind: 'claimed', who: 'sam', key: '12345678abcd', ttl: 10,
    id: 1, t: new Date(now - 1000).toISOString() };
  for (const kind of ['released', 'submitted']) {
    const end = { ...claim, kind, id: 2, t: new Date(now + 1000).toISOString() };
    if (kind === 'submitted') end.key = claim.key.slice(0, 8);
    const rows = Object.freeze([end, claim]);
    assert.deepEqual(activeClaims(rows, now).get(claim.ref), claim);
    assert.equal(activeClaims(rows, now + 1000).has(claim.ref), false);
  }
});
