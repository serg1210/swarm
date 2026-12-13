import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotScore } from '../../../../src/pilot.mjs';

test('pilot evidence only accepts canonical pull links with valid repository paths', () => {
  const row = { slot: 1, unaided: true, startedAt: '2026-12-01T08:00:00Z', verifiedPrAt: '2026-12-01T08:10:00Z' };
  const attempt = path => ({ ...row, verifiedPR: 'https://github.com/' + path });
  for (const path of ['team/../pull/2', './lib/pull/2', '-team/app/pull/1', 'org/app/pull/9007199254740992']) {
    assert.throws(() => pilotScore({ attempts: [attempt(path)] }), /canonical/i);
  }
  const ok = attempt('Org-1/lib.js/pull/27');
  assert.equal(pilotScore({ attempts: [ok] }).verified, 1);
  assert.throws(() => pilotScore({ attempts: [ok, { ...attempt('org-1/lib.js/pull/27'), slot: 2 }] }), /canonical/i);
});
