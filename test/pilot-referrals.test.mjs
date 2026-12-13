import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotOutcomes } from '../src/pilot-outcomes.mjs';

const AS_OF = '2026-12-12T12:00:00Z';
const score = (attempts) => pilotOutcomes({ attempts, adoptions: [] }, AS_OF);
const verified = (slot, n, extra = {}) => ({ slot, unaided: true, startedAt: '2026-12-12T09:00:00Z', verifiedPrAt: '2026-12-12T10:00:00Z',
  verifiedPR: 'https://github.com/o/r/pull/' + n, ...extra });

test('a chain of invitations counts each referred slot once, in any order', () => {
  const rows = [{ slot: 1, unaided: true }, verified(2, 1, { invitedBySlot: 1 }), { slot: 3, unaided: false, invitedBySlot: 2 },
    verified(4, 2, { invitedBySlot: 1 }), { slot: 5, unaided: true }];
  const out = score(rows);
  assert.deepEqual(out.referrals, { joined: 3, verifiedPrs: 2 });
  assert.deepEqual(score([...rows].reverse()).referrals, out.referrals);
  assert.equal(out.invited, 5);
  assert.equal(out.verifiedPrs, 2);
});

test('no referrals recorded leaves the output exactly as before', () => {
  const plain = [{ slot: 1, unaided: true }, verified(2, 3)];
  assert.ok(!('referrals' in score(plain)));
  assert.ok(!('referrals' in pilotOutcomes({ attempts: [{ unaided: true }], adoptions: [] }, AS_OF)));
});

test('self-referrals, unknown or invalid slots and cycles are rejected with a generic message', () => {
  const bad = [
    [{ slot: 1, unaided: true, invitedBySlot: 1 }],
    [{ slot: 1, unaided: true }, { slot: 2, unaided: true, invitedBySlot: 4 }],
    [{ slot: 1, unaided: true }, { slot: 2, unaided: true, invitedBySlot: '1' }],
    [{ slot: 1, unaided: true, invitedBySlot: 2 }, { slot: 2, unaided: true, invitedBySlot: 1 }],
    [{ slot: 3, unaided: true, invitedBySlot: 1 }, { slot: 1, unaided: true, invitedBySlot: 2 }, { slot: 2, unaided: true, invitedBySlot: 3 }],
    [{ slot: 1, unaided: true }, { unaided: true, invitedBySlot: 1 }],
    [{ slot: 1, unaided: true }, { slot: 2, unaided: true, invitedBySlot: 1 }, { unaided: true }],
  ];
  for (const rows of bad) {
    assert.throws(() => score(rows), (e) => !/github|\/pull\//i.test(e.message), JSON.stringify(rows));
  }
});
