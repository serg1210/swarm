import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClaims } from '../site/live.mjs';

const now = Date.UTC(2026, 11, 12);
const at = offset => new Date(now + offset).toISOString();
const claim = { id: 2, kind: 'claimed', ref: 'core/a', key: 'abcdefghijk', who: 'sam', t: at(0), ttl: 1 };
const held = (events, offset = 0) => activeClaims(Object.freeze(events), now + offset).get(claim.ref);

test('claims, releases and PRs take effect at their timestamp, never before it', () => {
  assert.equal(held([claim], -1), undefined);
  assert.equal(held([claim]), claim);
  for (const kind of ['released', 'submitted']) {
    const end = { ...claim, kind, key: kind === 'submitted' ? 'abcdefgh' : claim.key, id: 3, t: at(1) };
    assert.equal(held([end, claim]), claim);
    assert.equal(held([end, claim], 1), undefined);
    assert.equal(held([{ ...end, t: 'invalid' }, claim]), claim);
  }
});

test('same-second IDs, owner matching, key prefixes and TTL still govern claims', () => {
  const release = { ...claim, kind: 'released', id: 3 };
  assert.equal(held([release, claim]), undefined);
  assert.equal(held([claim, { ...release, id: 1 }]), claim);
  assert.equal(held([claim, { ...release, who: 'pat' }]), claim);
  assert.equal(held([claim, { ...release, kind: 'submitted', key: 'abcdefgh' }]), undefined);
  assert.equal(held([claim, { ...release, kind: 'submitted', key: 'abcdefgx' }]), claim);
  assert.equal(held([claim], 59_999), claim);
  assert.equal(held([claim], 60_000), undefined);
});
