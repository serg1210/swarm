import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotOutcomes } from '../../../../src/pilot-outcomes.mjs';

const day = n => '2026-01-' + String(n).padStart(2, '0') + 'T00:00:00Z';
const attempt = { unaided: true, startedAt: day(1), verifiedPrAt: day(2), mergedAt: day(3), independent: true };
const adoption = { repo: 'org/one', issue: 1, mergedAt: day(1), setupMinutes: 4 };
const next = { issue: 2, requestedAt: day(8) };

test('count invites independently from completions and include the 24-hour boundary', () => {
  const attempts = [attempt, { ...attempt, independent: false }, { ...attempt, mergedAt: day(4) },
    { unaided: true, startedAt: day(4) }, { unaided: false }];
  assert.deepEqual(pilotOutcomes({ attempts, adoptions: [] }, day(9)), {
    invited: 5, unaided: 4, started: 4, verifiedPrs: 3, independentMerges24h: 1,
    repeated: 0, pending: 0, expired: 0, setupMinutes: 0,
  });
});

test('repeat demand requires a different issue and an observed, on-time request', () => {
  const adoptions = [
    { ...adoption, next },
    { ...adoption, repo: 'org/two', next: { ...next, issue: 1 } },
    { ...adoption, repo: 'org/three', next: { ...next, requestedAt: day(1) } },
    { ...adoption, repo: 'org/four', next: { ...next, requestedAt: day(9) } },
    { ...adoption, repo: 'org/five', mergedAt: day(5) },
  ];
  const data = { attempts: [], adoptions };
  assert.equal(pilotOutcomes(data, day(7)).pending, 5);
  assert.deepEqual(pilotOutcomes(data, day(9)), {
    invited: 0, unaided: 0, started: 0, verifiedPrs: 0, independentMerges24h: 0,
    repeated: 1, pending: 1, expired: 3, setupMinutes: 20,
  });
});

test('bad data cannot inflate results', () => {
  for (const patch of [
    { attempts: [{ ...attempt, startedAt: day(3) }] }, { attempts: [{ unaided: 1 }] },
    { attempts: [{ unaided: true, mergedAt: day(2) }] },
    { adoptions: [adoption, { ...adoption, repo: 'ORG/One' }] },
    { adoptions: [{ ...adoption, setupMinutes: -1 }] },
    { adoptions: [{ ...adoption, mergedAt: day(10) }] },
    { adoptions: [{ ...adoption, next: { ...next, requestedAt: 'invalid' } }] },
  ]) assert.throws(() => pilotOutcomes({ attempts: [], adoptions: [], ...patch }, day(9)));
});
