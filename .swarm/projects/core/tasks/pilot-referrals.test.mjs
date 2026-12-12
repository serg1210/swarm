import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotOutcomes } from '../../../../src/pilot-outcomes.mjs';

test('count referred participants reaching verification once and without identities', () => {
  const score = attempts => pilotOutcomes({ attempts, adoptions: [] }, '2026-12-12T01:00:00Z');
  const a = { slot: 1, unaided: true }, b = { slot: 2, unaided: true, invitedBySlot: 1 };
  const c = { slot: 3, unaided: false, invitedBySlot: 2, startedAt: '2026-12-12T00:00:00Z',
    verifiedPrAt: '2026-12-12T00:11:00Z', verifiedPR: 'https://github.com/owner/repo/pull/2' };
  assert.deepEqual(score([c, a, b]).referrals, { joined: 2, verifiedPrs: 1 });
  assert.ok(!JSON.stringify(score([a, b, c])).includes('owner'));
  assert.equal(score([a]).referrals, undefined);
  for (const rows of [[b], [a, { ...b, invitedBySlot: 2 }], [{ ...a, invitedBySlot: 3 }, b, c], [a, b, { unaided: true }]]) {
    assert.throws(() => score(rows));
  }
});
