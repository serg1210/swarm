import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotScore } from '../src/pilot.mjs';

const row = { slot: 1, unaided: true, startedAt: '2026-12-01T08:00:00Z', verifiedPrAt: '2026-12-01T08:10:00Z' };
const attempt = (verifiedPR, slot = 1) => ({ ...row, slot, verifiedPR });
const score = (...urls) => pilotScore({ attempts: urls.map((url, i) => attempt(url, i + 1)) });

test('malformed repository paths and pull numbers are not counted as verified PRs', () => {
  for (const path of ['team/../pull/2', 'team/./pull/2', './lib/pull/2', '../lib/pull/2', '-team/app/pull/1',
    'team-/app/pull/1', 'te_am/app/pull/1', 'a'.repeat(40) + '/app/pull/1', 'org/a b/pull/1', 'org/app/extra/pull/1',
    'org/app/pull/0', 'org/app/pull/01', 'org/app/pull/-1', 'org/app/pull/1.5',
    'org/app/pull/9007199254740992', 'org/app/pull/' + '9'.repeat(400), 'org/app/pull/1\n']) {
    assert.throws(() => score('https://github.com/' + path), /canonical/i, path);
  }
  for (const url of ['http://github.com/org/app/pull/1', 'https://www.github.com/org/app/pull/1',
    'https://github.com/org/app/pull/1/', 'https://github.com/org/app/pulls/1', 42]) {
    assert.throws(() => score(url), /canonical/i, String(url));
  }
});

test('valid links still count once each, with case-insensitive duplicate detection', () => {
  const max = 'https://github.com/' + 'a'.repeat(39) + '/_x.y-z/pull/' + Number.MAX_SAFE_INTEGER;
  assert.equal(score('https://github.com/Org-1/lib.js/pull/27', max).verified, 2);
  assert.throws(() => score('https://github.com/Org-1/lib.js/pull/27', 'https://github.com/org-1/LIB.JS/pull/27'), /canonical/i);
  assert.throws(() => pilotScore({ attempts: [{ ...row, verifiedPR: 'https://github.com/org/app/pull/1', verifiedPrAt: undefined }] }), /both/);
});
